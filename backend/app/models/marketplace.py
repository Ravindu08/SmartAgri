from datetime import datetime, timezone
from decimal import Decimal
from enum import Enum
from typing import Optional
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    false,
)
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class MarketplaceListingStatus(str, Enum):
    ACTIVE = "Active"
    RESERVED = "Reserved"
    SOLD = "Sold"
    ARCHIVED = "Archived"


class MarketplaceOrderStatus(str, Enum):
    PENDING = "Pending"
    CONFIRMED = "Confirmed"
    DELIVERED = "Delivered"
    COMPLETED = "Completed"
    REJECTED = "Rejected"
    CANCELLED = "Cancelled"


class OrderPaymentStatus(str, Enum):
    UNPAID = "Unpaid"
    PAID = "Paid"


class MarketplaceListing(Base):
    __tablename__ = "marketplace_listings"
    __table_args__ = (
        # 0 is allowed: a sold-out listing stays as a row with no stock.
        CheckConstraint("quantity >= 0", name="ck_marketplace_listings_quantity"),
        CheckConstraint("price_per_unit > 0", name="ck_marketplace_listings_price"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        nullable=False,
        default=uuid4,
    )
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    crop_name: Mapped[str] = mapped_column(String(255), nullable=False)
    crop_type: Mapped[str] = mapped_column(String(128), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3), nullable=False)
    unit: Mapped[str] = mapped_column(String(32), nullable=False, default="kg")
    price_per_unit: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    location: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    image: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    listing_type: Mapped[str] = mapped_column(String(32), nullable=False, default="crop")
    status: Mapped[MarketplaceListingStatus] = mapped_column(
        SAEnum(
            MarketplaceListingStatus,
            name="marketplace_listing_status",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=MarketplaceListingStatus.ACTIVE,
    )
    # Set when an admin takes a listing down; its owner cannot put it back.
    archived_by_admin: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    owner = relationship("User", foreign_keys=[owner_id], lazy="joined")

    @property
    def owner_name(self) -> str:
        return self.owner.full_name if self.owner is not None else ""


class MarketplaceOrder(Base):
    __tablename__ = "marketplace_orders"
    __table_args__ = (
        CheckConstraint("requested_quantity > 0", name="ck_marketplace_orders_quantity"),
        CheckConstraint(
            "proposed_price IS NULL OR proposed_price > 0", name="ck_marketplace_orders_proposed"
        ),
        CheckConstraint(
            "agreed_price IS NULL OR agreed_price > 0", name="ck_marketplace_orders_agreed"
        ),
        CheckConstraint(
            "counter_offer_price IS NULL OR counter_offer_price > 0",
            name="ck_marketplace_orders_counter",
        ),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        nullable=False,
        default=uuid4,
    )
    listing_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("marketplace_listings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    buyer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    seller_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    requested_quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3), nullable=False)
    proposed_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    agreed_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    buyer_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    seller_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    counter_offer_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    status: Mapped[MarketplaceOrderStatus] = mapped_column(
        SAEnum(
            MarketplaceOrderStatus,
            name="marketplace_order_status",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=MarketplaceOrderStatus.PENDING,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
    accepted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    payment_status: Mapped[OrderPaymentStatus] = mapped_column(
        SAEnum(
            OrderPaymentStatus,
            name="order_payment_status",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=OrderPaymentStatus.UNPAID,
    )
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    listing = relationship("MarketplaceListing", lazy="joined")
    buyer = relationship("User", foreign_keys=[buyer_id], lazy="joined")
    seller = relationship("User", foreign_keys=[seller_id], lazy="joined")

    @property
    def listing_name(self) -> str:
        return self.listing.crop_name if self.listing is not None else ""

    @property
    def unit(self) -> str:
        return self.listing.unit if self.listing is not None else "units"

    @property
    def listing_type(self) -> str:
        return self.listing.listing_type if self.listing is not None else "crop"

    @property
    def buyer_name(self) -> str:
        return self.buyer.full_name if self.buyer is not None else ""

    # Phone numbers are only shared once the seller has confirmed the order —
    # a Pending/Rejected/Cancelled request shouldn't leak either side's contact info.
    _PHONE_VISIBLE_STATUSES = frozenset(
        {
            MarketplaceOrderStatus.CONFIRMED,
            MarketplaceOrderStatus.DELIVERED,
            MarketplaceOrderStatus.COMPLETED,
        }
    )

    @property
    def buyer_phone(self) -> Optional[str]:
        if self.status not in self._PHONE_VISIBLE_STATUSES:
            return None
        return self.buyer.phone_number if self.buyer is not None else None

    @property
    def seller_name(self) -> str:
        return self.seller.full_name if self.seller is not None else ""

    @property
    def seller_phone(self) -> Optional[str]:
        if self.status not in self._PHONE_VISIBLE_STATUSES:
            return None
        return self.seller.phone_number if self.seller is not None else None


class MarketplaceNegotiationMessage(Base):
    """Append-only negotiation thread. order.buyer_note/seller_note/
    counter_offer_price stay as the *current* offer snapshot (used by
    update_order_status when confirming), but every message that was ever
    sent is preserved here instead of being overwritten."""

    __tablename__ = "marketplace_negotiation_messages"
    __table_args__ = (
        CheckConstraint(
            "proposed_price IS NULL OR proposed_price > 0",
            name="ck_marketplace_negotiation_messages_price",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    order_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("marketplace_orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    proposed_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 2), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    sender = relationship("User", foreign_keys=[sender_id], lazy="joined")

    @property
    def sender_name(self) -> str:
        return self.sender.full_name if self.sender is not None else ""
