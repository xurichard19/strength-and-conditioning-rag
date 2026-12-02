import json
import logging
import httpx
import sentry_sdk
from dataclasses import dataclass
from uuid import UUID

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import get_settings
from app.http import get_http_client

bearer_scheme = HTTPBearer(auto_error=False)
AUTH_CHALLENGE = {"WWW-Authenticate": "Bearer"}
logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class AuthUser:
    id: str
    email: str | None
    access_token: str


def require_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthUser:
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="authentication required",
            headers=AUTH_CHALLENGE,
        )

    return verify_supabase_token(credentials.credentials)


def verify_supabase_token(access_token: str) -> AuthUser:
    settings = get_settings()
    supabase_url = settings.supabase_url.rstrip("/")
    url = f"{supabase_url}/auth/v1/user"

    headers = {"Authorization": f"Bearer {access_token}", "apikey": settings.supabase_publishable_key}

    try:
        with sentry_sdk.start_span(op="auth", name="auth.verify_session"), \
                get_http_client().stream("GET", url, headers=headers) as response:
            if response.status_code in {status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN}:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="invalid or expired session",
                    headers=AUTH_CHALLENGE,
                )
            if not response.is_success:
                raise HTTPException(status.HTTP_502_BAD_GATEWAY, "supabase auth validation failed")
            payload = json.loads(response.read().decode("utf-8"))
    except httpx.RequestError as exc:
        logger.warning("authentication unavailable reason=supabase_auth_unreachable")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="supabase auth is unavailable",
        ) from exc
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(502, "invalid auth service response") from exc

    user_id = payload.get("id") if isinstance(payload, dict) else None
    if not isinstance(user_id, str) or not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid session user",
            headers=AUTH_CHALLENGE,
        )

    email = payload.get("email")
    user = AuthUser(id=user_id, email=email if isinstance(email, str) else None, access_token=access_token)
    return user


def delete_auth_user(user_id: str) -> None:
    """
    permanently delete a supabase auth user with the backend secret key

    the database cascades the profile and every row the user owns. a user that
    is already gone counts as deleted, so a repeat after a lost response is not
    an error. a timeout leaves the outcome uncertain and is reported as 503.

    - **user_id**: verified caller id from require_user, never client input
    - **returns**: none; failures raise httpexception with a lowercase detail
    """

    settings = get_settings()
    if settings.supabase_secret_key is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "account deletion is not configured")
    try:
        user_uuid = UUID(user_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid session user",
            headers=AUTH_CHALLENGE,
        ) from exc

    url = f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users/{user_uuid}"
    # secret keys are not jwts: send them as apikey only, as the data transport does
    headers = {"apikey": settings.supabase_secret_key.get_secret_value(), "Accept": "application/json"}

    try:
        with sentry_sdk.start_span(op="auth", name="auth.delete_user"), \
                get_http_client().stream("DELETE", url, headers=headers) as response:
            if response.status_code == status.HTTP_404_NOT_FOUND:
                logger.info("account deletion found no auth user")
                return
            if not response.is_success:
                logger.warning("account deletion failed status=%s", response.status_code)
                raise HTTPException(status.HTTP_502_BAD_GATEWAY, "supabase account deletion failed")
    except httpx.RequestError as exc:
        logger.warning("account deletion unavailable reason=supabase_auth_unreachable")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="supabase auth is unavailable",
        ) from exc
