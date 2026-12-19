from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.marketplace import (
    MarketplaceListingStatus,
    MarketplaceOrderStatus,
    OrderPaymentStatus,
)

# Largest values a listing or order may hold. The total of one order must also fit
# the payment column, Numeric(12, 2).
MAX_QUANTITY = 1_000_000
MAX_PRICE = 10_000_000
MAX_ORDER_TOTAL = 9_999_999_999.99


def _qty(**kw):
    return Field(gt=0, le=MAX_QUANTITY, allow_inf_nan=False, **kw)


def _price(**kw):
    return Field(gt=0, le=MAX_PRICE, allow_inf_nan=False, **kw)


class MarketplaceListingBase(BaseModel):
    crop_name: str = Field(min_length=1, max_length=255)
    crop_type: str = Field(default="General", max_length=128)
    quantity: float = _qty()
    unit: str = Field(min_length=1, max_length=32)
    price_per_unit: float = _price()
    description: Optional[str] = Field(default=None, max_length=2000)
    location: Optional[str] = Field(default=None, max_length=255)
    image: Optional[str] = None
    listing_type: Literal["crop", "product"] = "crop"


class MarketplaceListingCreate(MarketplaceListingBase):
    # A new listing is always on sale; Sold and Archived come from what happens to it.
    status: Literal[MarketplaceListingStatus.ACTIVE] = MarketplaceListingStatus.ACTIVE


class MarketplaceListingUpdate(BaseModel):
    crop_name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    crop_type: Optional[str] = Field(default=None, max_length=128)
    quantity: Optional[float] = _qty(default=None)
    unit: Optional[str] = Field(default=None, min_length=1, max_length=32)
    price_per_unit: Optional[float] = _price(default=None)
    description: Optional[str] = Field(default=None, max_length=2000)
    location: Optional[str] = Field(default=None, max_length=255)
    image: Optional[str] = None
    status: Optional[MarketplaceListingStatus] = None


class MarketplaceListingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    owner_id: int
    owner_name: str
    crop_name: str
    crop_type: str
    quantity: float
    unit: str
    price_per_unit: float
    description: Optional[str] = None
    location: Optional[str] = None
    image: Optional[str] = None
    listing_type: str = "crop"
    status: MarketplaceListingStatus
    archived_by_admin: bool = False
    created_at: datetime
    updated_at: datetime
    # Aggregated from the ratings table in the listings endpoints
    seller_rating: Optional[float] = None
    seller_rating_count: int = 0


class MarketplaceOrderCreate(BaseModel):
    listing_id: UUID
    requested_quantity: float = _qty()
    proposed_price: Optional[float] = _price(default=None)
    buyer_note: Optional[str] = Field(default=None, max_length=2000)


class MarketplaceOrderStatusUpdate(BaseModel):
    status: MarketplaceOrderStatus
    seller_note: Optional[str] = Field(default=None, max_length=2000)
    counter_offer_price: Optional[float] = _price(default=None)
    # Sent by a buyer accepting a counter-offer: the price they were shown.
    accepted_price: Optional[float] = _price(default=None)


class MarketplaceNegotiationCreate(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    proposed_price: Optional[float] = _price(default=None)


class NegotiationMessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sender_id: int
    sender_name: str
    message: str
    proposed_price: Optional[float] = None
    created_at: datetime


class MarketplaceOrderRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    listing_id: UUID
    listing_name: str
    buyer_id: int
    buyer_name: str
    buyer_phone: Optional[str] = None
    seller_id: int
    seller_name: str
    seller_phone: Optional[str] = None
    requested_quantity: float
    unit: str = "units"
    listing_type: str = "crop"
    proposed_price: Optional[float] = None
    agreed_price: Optional[float] = None
    buyer_note: Optional[str] = None
    seller_note: Optional[str] = None
    counter_offer_price: Optional[float] = None
    status: MarketplaceOrderStatus
    created_at: datetime
    updated_at: datetime
    accepted_at: Optional[datetime] = None
    delivered_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    payment_status: OrderPaymentStatus
    paid_at: Optional[datetime] = None
    # Filled in by the order-list endpoints: has the buyer already rated this order?
    rated: bool = False
