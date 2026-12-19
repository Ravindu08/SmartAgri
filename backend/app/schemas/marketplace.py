from datetime import datetime
from typing import Annotated, Literal, Optional
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.models.marketplace import (
    MarketplaceListingStatus,
    MarketplaceOrderStatus,
    OrderPaymentStatus,
)
from app.utils.numbers import MONEY_PLACES, QUANTITY_PLACES, round_positive

# Largest values a listing or order may hold. The total of one order must also fit
# the payment column, Numeric(12, 2).
MAX_QUANTITY = 1_000_000
MAX_PRICE = 10_000_000
MAX_ORDER_TOTAL = 9_999_999_999.99


# Stored as Numeric(12, 3) and Numeric(12, 2): extra decimals are rounded here, and a
# value that rounds to zero is refused.
Quantity = Annotated[
    float,
    Field(gt=0, le=MAX_QUANTITY, allow_inf_nan=False),
    AfterValidator(lambda v: round_positive(v, QUANTITY_PLACES)),
]
Price = Annotated[
    float,
    Field(gt=0, le=MAX_PRICE, allow_inf_nan=False),
    AfterValidator(lambda v: round_positive(v, MONEY_PLACES)),
]


class MarketplaceListingBase(BaseModel):
    crop_name: str = Field(min_length=1, max_length=255)
    crop_type: str = Field(default="General", max_length=128)
    quantity: Quantity
    unit: str = Field(min_length=1, max_length=32)
    price_per_unit: Price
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
    quantity: Optional[Quantity] = None
    unit: Optional[str] = Field(default=None, min_length=1, max_length=32)
    price_per_unit: Optional[Price] = None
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
    requested_quantity: Quantity
    proposed_price: Optional[Price] = None
    buyer_note: Optional[str] = Field(default=None, max_length=2000)


class MarketplaceOrderStatusUpdate(BaseModel):
    status: MarketplaceOrderStatus
    seller_note: Optional[str] = Field(default=None, max_length=2000)
    counter_offer_price: Optional[Price] = None
    # Sent by a buyer accepting a counter-offer: the price they were shown.
    accepted_price: Optional[Price] = None


class MarketplaceNegotiationCreate(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    proposed_price: Optional[Price] = None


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
