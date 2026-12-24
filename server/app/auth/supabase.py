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
    """ - **credentials**: bearer credentials from the authorization header, if present
    - **returns**: verified account and access token, or an authentication error """
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="authentication required",
            headers=AUTH_CHALLENGE,
        )

    return verify_supabase_token(credentials.credentials)


def verify_supabase_token(access_token: str) -> AuthUser:
    """ - **access_token**: supabase access token to verify
    - **returns**: account verified by supabase, including its access token """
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

    try:
        user_id = str(UUID(payload["id"]))
    except (KeyError, ValueError, TypeError, AttributeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid session user",
            headers=AUTH_CHALLENGE,
        ) from exc

    email = payload.get("email")
    return AuthUser(id=user_id, email=email if isinstance(email, str) else None, access_token=access_token)
