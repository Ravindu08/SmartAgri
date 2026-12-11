from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.user import UserRole
from app.schemas.user import Language, UserRead


class UserRegister(BaseModel):
    full_name: str = Field(min_length=2, max_length=255)
    email: EmailStr
    password: str = Field(min_length=8, max_length=255)
    roles: list[UserRole] = Field(default_factory=lambda: [UserRole.TRADER])
    language: Language = "en"


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class AuthResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    access_token: str
    token_type: str = "bearer"
    redirect_to: str
    user: UserRead


class MfaChallenge(BaseModel):
    """Login step one for an admin with an authenticator app: the password was right,
    now a code is needed. No access token and no cookie are issued yet."""

    mfa_required: bool = True
    mfa_token: str


class MfaLoginRequest(BaseModel):
    mfa_token: str
    code: str = Field(min_length=6, max_length=20)


class MfaStatus(BaseModel):
    enabled: bool
    recovery_codes_left: int


class MfaSetup(BaseModel):
    secret: str
    otpauth_uri: str


class MfaCode(BaseModel):
    code: str = Field(min_length=6, max_length=20)


class MfaEnabled(BaseModel):
    recovery_codes: list[str]


class MfaDisable(BaseModel):
    password: str
    code: str = Field(min_length=6, max_length=20)
