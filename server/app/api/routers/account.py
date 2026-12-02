from fastapi import APIRouter, Depends, Response

from app.api.errors import PRIVATE_HEADERS, private_response
from app.auth.supabase import AuthUser, delete_auth_user, require_user


router = APIRouter(prefix="/account", tags=["account"], dependencies=[Depends(private_response)])


@router.delete("", status_code=204)
def delete_account(user: AuthUser = Depends(require_user)) -> Response:
    """
    permanently delete the caller's account and everything it owns

    removes the supabase auth user; the database cascades the profile,
    onboarding answers, plans, workouts, sports sessions and conversations.
    the app store requires this to be available inside the app.

    - **user**: verified identity; the deleted account is always the caller's own
    - **returns**: 204 once supabase confirms the user no longer exists
    """

    delete_auth_user(user.id)
    return Response(status_code=204, headers=PRIVATE_HEADERS)
