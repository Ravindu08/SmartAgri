"""Exact decimal numbers for stock, prices and sizes.

The database holds them as Numeric, so 1 - 0.7 - 0.3 is 0 there. The API still
speaks plain JSON numbers (floats); these helpers are the only place a float is
turned into a Decimal, so a float's rounding error never reaches the database.
"""

from decimal import ROUND_HALF_UP, Decimal

QUANTITY_PLACES = 3
MONEY_PLACES = 2


def to_decimal(value: float | int | str | Decimal, places: int) -> Decimal:
    """`value` rounded half up to `places` decimals. A float goes through its
    shortest text form, so 0.7 is 0.7 and not 0.6999999999999999556."""
    exact = value if isinstance(value, Decimal) else Decimal(str(value))
    return exact.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def plain_number(value: Decimal) -> str:
    """For text people read: 10.000 is "10" and 2.500 is "2.5"."""
    return f"{value.normalize():f}"


def to_quantity(value) -> Decimal:
    return to_decimal(value, QUANTITY_PLACES)


def to_money(value) -> Decimal:
    return to_decimal(value, MONEY_PLACES)


def round_positive(value: float, places: int) -> float:
    """For request fields: round to what is stored, refuse what rounds to nothing."""
    rounded = to_decimal(value, places)
    if rounded <= 0:
        raise ValueError(f"must be at least {Decimal(1).scaleb(-places)}")
    return float(rounded)
