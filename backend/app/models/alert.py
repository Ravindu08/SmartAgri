from datetime import date, datetime, timezone

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class AlertLog(Base):
    """One row per alert, reminder or summary already made, so a job that runs
    twice sends nothing twice. Reminders have no bell item, so this cannot live on
    the notification."""

    __tablename__ = "alert_log"
    __table_args__ = (UniqueConstraint("user_id", "key", name="uq_alert_log_user_key"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    key: Mapped[str] = mapped_column(String(160), nullable=False)
    # The date in Sri Lanka it was made on: spells and weekly limits are counted from it.
    day: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
