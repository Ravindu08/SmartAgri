"""SQLAlchemy model package.

Importing every model module here is what populates ``Base.metadata``. Alembic's
env.py relies on it (``from app import models``) so that autogenerate can see the
full schema — without these imports it would see no tables and emit DROPs.
``__all__`` marks them as deliberate re-exports rather than unused imports.
"""

from app.models.activity import Feedback, UserActivity
from app.models.admin_mfa import AdminMfa, AdminRecoveryCode
from app.models.alert import AlertLog
from app.models.crop import Crop
from app.models.cultivation import CultivationSession, CultivationTask
from app.models.farm import Farm
from app.models.job_run import JobRun
from app.models.marketplace import (
    MarketplaceListing,
    MarketplaceNegotiationMessage,
    MarketplaceOrder,
)
from app.models.notification import Notification
from app.models.payment import Payment
from app.models.rating import Rating
from app.models.refresh_token import RefreshToken
from app.models.user import User, UserRole

__all__ = [
    "AdminMfa",
    "AdminRecoveryCode",
    "AlertLog",
    "Crop",
    "CultivationSession",
    "CultivationTask",
    "Farm",
    "Feedback",
    "JobRun",
    "MarketplaceListing",
    "MarketplaceOrder",
    "MarketplaceNegotiationMessage",
    "User",
    "UserActivity",
    "UserRole",
    "Payment",
    "Rating",
    "Notification",
    "RefreshToken",
]
