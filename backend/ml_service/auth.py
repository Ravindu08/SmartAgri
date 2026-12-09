"""Who is calling."""
from app.core.deps import get_current_user as _get_current_user
from fastapi import Depends
from fastapi import HTTPException


def current_user_id(user=Depends(_get_current_user)) -> str:
    """The logged-in user's id, in the string form cultivation_sessions.user_id stores."""
    return str(user.id)


def _require_owner(path_user_id: str, uid: str) -> None:
    # The user id stays in the URL for client compatibility, but it is only
    # honoured when it matches the token — it is never trusted on its own.
    if path_user_id != uid:
        raise HTTPException(403, "You can only access your own cultivations")
