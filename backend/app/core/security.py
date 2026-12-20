import base64
import hashlib
import hmac
import os
from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError
from pwdlib.hashers.argon2 import Argon2Hasher

_SECRET_KEY = os.getenv("SECRET_KEY")
# Every template in the repo ships a key starting with "change" (.env.example,
# .env.docker.example), so match the prefix rather than one exact string.
if not _SECRET_KEY or _SECRET_KEY.lower().startswith("change") or len(_SECRET_KEY) < 16:
    raise RuntimeError(
        "SECRET_KEY environment variable is not set or is still the placeholder value. "
        "Set a strong random key in backend/.env before starting the server."
    )
SECRET_KEY = _SECRET_KEY
ALGORITHM = os.getenv("ALGORITHM", "HS256")  # read from .env; default HS256
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15"))
REFRESH_TOKEN_EXPIRE_DAYS = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7"))

# New passwords are stored with Argon2. Accounts created earlier hold a
# PBKDF2-SHA256 hash written by passlib, which is replaced at their next login.
_password_hash = PasswordHash((Argon2Hasher(),))  # allow-secret
_LEGACY_PREFIX = "$pbkdf2-sha256$"


def _ab64_decode(text: str) -> bytes:
    """passlib's base64: "." instead of "+", and no padding."""
    return base64.b64decode(text.replace(".", "+") + "=" * (-len(text) % 4), validate=True)


def _verify_legacy(plain_password: str, hashed_password: str) -> bool:
    try:
        rounds, salt, checksum = hashed_password.removeprefix(_LEGACY_PREFIX).split("$")
        expected = _ab64_decode(checksum)
        actual = hashlib.pbkdf2_hmac(
            "sha256", plain_password.encode("utf-8"), _ab64_decode(salt), int(rounds)
        )
    except ValueError:
        return False
    return hmac.compare_digest(actual, expected)


def hash_secret(value: str) -> str:
    """SHA-256 of a reset token or e-mail code. Only this is stored, so a copy of the
    database holds nothing that can be typed into the site. The values are random
    (a 6-digit code is protected by the attempt cap, not by the hash), so no salt."""
    return hashlib.sha256(value.strip().encode()).hexdigest()


def secret_matches(stored: str | None, supplied: str) -> bool:
    """Constant-time check of a supplied token or code against its stored hash."""
    if not stored:
        return False
    return hmac.compare_digest(stored, hash_secret(supplied))


def verify_password(plain_password: str, hashed_password: str) -> bool:
    if hashed_password.startswith(_LEGACY_PREFIX):
        return _verify_legacy(plain_password, hashed_password)
    try:
        return _password_hash.verify(plain_password, hashed_password)
    except UnknownHashError:
        return False


def needs_rehash(hashed_password: str) -> bool:
    return hashed_password.startswith(_LEGACY_PREFIX)


def hash_password(password: str) -> str:
    return _password_hash.hash(password)


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    payload = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    payload.update({"exp": expire, "type": "access"})
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def create_refresh_token(data: dict, jti: str, family: str, expires_at: datetime) -> str:
    payload = {**data, "jti": jti, "fam": family, "exp": expires_at, "type": "refresh"}
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_token(token: str) -> dict:
    return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])


def token_claims(user) -> dict:
    """The claims every token carries: the user id and their token_version."""
    return {"sub": str(user.id), "ver": user.token_version}


def new_access_token(user) -> str:
    return create_access_token(data=token_claims(user))


def token_is_current(payload: dict, user) -> bool:
    """False for a token issued before the user's last password change.

    Tokens from before this claim existed carry no "ver" and count as 0.
    """
    return payload.get("ver", 0) == user.token_version
