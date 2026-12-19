"""Exact stock and money, CHECK rules, real dates and a real owner for cultivations; no Visitor role

Audit phase 3 (M5, M4) and the removal of forced password changes:

* stock, prices and farm size become Numeric (3 and 2 decimals) instead of floating point
* CHECK rules: stock >= 0, prices and order quantity > 0, rating 1..5, farm size > 0
* cultivation_sessions.user_id becomes an integer foreign key to users (rows whose owner
  does not exist, or whose user id is not a number, are deleted first and counted in the
  output); planting and task dates become real dates
* the user_role type loses 'Visitor' (a deleted account keeps the role Trader and no roles)
* users.must_change_password is dropped (nothing can set it any more)

The upgrade stops with a message, before changing anything it cannot undo, when a live
account still holds the Visitor role or a value would break a new rule.

Revision ID: c9d0e1f2a3b5
Revises: b8c9d0e1f2a4
Create Date: 2026-12-19
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c9d0e1f2a3b5"
down_revision: Union[str, None] = "b8c9d0e1f2a4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (table, column, scale, nullable)
NUMERIC = [
    ("marketplace_listings", "quantity", 3, False),
    ("marketplace_listings", "price_per_unit", 2, False),
    ("marketplace_orders", "requested_quantity", 3, False),
    ("marketplace_orders", "proposed_price", 2, True),
    ("marketplace_orders", "agreed_price", 2, True),
    ("marketplace_orders", "counter_offer_price", 2, True),
    ("marketplace_negotiation_messages", "proposed_price", 2, True),
    ("farms", "farm_size", 3, False),
]

# (table, name, rule)
CHECKS = [
    ("marketplace_listings", "ck_marketplace_listings_quantity", "quantity >= 0"),
    ("marketplace_listings", "ck_marketplace_listings_price", "price_per_unit > 0"),
    ("marketplace_orders", "ck_marketplace_orders_quantity", "requested_quantity > 0"),
    (
        "marketplace_orders",
        "ck_marketplace_orders_proposed",
        "proposed_price IS NULL OR proposed_price > 0",
    ),
    (
        "marketplace_orders",
        "ck_marketplace_orders_agreed",
        "agreed_price IS NULL OR agreed_price > 0",
    ),
    (
        "marketplace_orders",
        "ck_marketplace_orders_counter",
        "counter_offer_price IS NULL OR counter_offer_price > 0",
    ),
    (
        "marketplace_negotiation_messages",
        "ck_marketplace_negotiation_messages_price",
        "proposed_price IS NULL OR proposed_price > 0",
    ),
    ("ratings", "ck_ratings_score", "score BETWEEN 1 AND 5"),
    ("farms", "ck_farms_size", "farm_size > 0"),
]

DATE_PATTERN = r"^\d{4}-\d{2}-\d{2}$"


def _scalar(sql: str):
    return op.get_bind().execute(sa.text(sql)).scalar()


def _say(message: str) -> None:
    print(f"[c9d0e1f2a3b5] {message}")


def _preflight() -> None:
    live_visitors = _scalar(
        "SELECT count(*) FROM users WHERE deleted_at IS NULL "
        "AND (role::text = 'Visitor' OR roles::text LIKE '%Visitor%')"
    )
    if live_visitors:
        raise RuntimeError(
            f"{live_visitors} account(s) that are not deleted still hold the Visitor role. "
            "Decide what they become (or remove them) before running this migration."
        )
    for table, column, scale, _ in NUMERIC:
        unit = f"1e-{scale}"
        # Zero is allowed for stock only; everything else must stay above zero once rounded.
        allow_zero = (table, column) == ("marketplace_listings", "quantity")
        bad_sql = (
            f"{column} IS NOT NULL AND round({column}::numeric, {scale}) "
            f"{'<' if allow_zero else '<='} 0"
        )
        bad = _scalar(f"SELECT count(*) FROM {table} WHERE {bad_sql}")
        if bad:
            raise RuntimeError(
                f"{bad} row(s) in {table}.{column} would break the new rule "
                f"(rounds below {unit}, or is not positive). Fix or remove them first."
            )
    bad_rating = _scalar("SELECT count(*) FROM ratings WHERE score NOT BETWEEN 1 AND 5")
    if bad_rating:
        raise RuntimeError(f"{bad_rating} rating(s) are outside 1 to 5. Fix them first.")
    for table, column in (
        ("cultivation_sessions", "planting_date"),
        ("cultivation_tasks", "scheduled_date"),
    ):
        bad = _scalar(f"SELECT count(*) FROM {table} WHERE {column} !~ '{DATE_PATTERN}'")
        if bad:
            raise RuntimeError(f"{bad} row(s) in {table}.{column} are not YYYY-MM-DD dates.")


def upgrade() -> None:
    _preflight()

    # ── users: Visitor role and forced password change ──
    op.drop_column("users", "must_change_password")
    op.execute("ALTER TABLE users ALTER COLUMN role DROP DEFAULT")
    op.execute("ALTER TABLE users ALTER COLUMN role TYPE varchar(32) USING role::text")
    moved = _scalar("SELECT count(*) FROM users WHERE role = 'Visitor'")
    # Only deleted accounts are left here (checked above): a closed shell, no roles.
    op.execute("UPDATE users SET role = 'Trader', roles = '[]'::json WHERE role = 'Visitor'")
    op.execute(
        "UPDATE users SET roles = '[]'::json WHERE deleted_at IS NOT NULL "
        "AND roles::text LIKE '%Visitor%'"
    )
    op.execute("DROP TYPE user_role")
    op.execute("CREATE TYPE user_role AS ENUM ('Admin', 'Land Owner', 'Trader')")
    op.execute("ALTER TABLE users ALTER COLUMN role TYPE user_role USING role::user_role")
    _say(f"{moved} deleted account(s) moved from Visitor to a closed shell (Trader, no roles)")

    # ── exact numbers ──
    for table, column, scale, _nullable in NUMERIC:
        op.execute(
            f"ALTER TABLE {table} ALTER COLUMN {column} TYPE numeric(12, {scale}) "
            f"USING round({column}::numeric, {scale})"
        )

    # ── rules ──
    for table, name, rule in CHECKS:
        op.create_check_constraint(name, table, rule)

    # ── cultivation sessions: a real owner and real dates ──
    gone = _scalar(
        "SELECT count(*) FROM cultivation_sessions s WHERE s.user_id !~ '^[0-9]+$' "
        "OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id::text = s.user_id)"
    )
    _say(
        f"deleting {gone} cultivation session(s) whose owner is not an existing user (tasks go with them)"
    )
    op.execute(
        "DELETE FROM cultivation_sessions s WHERE s.user_id !~ '^[0-9]+$' "
        "OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id::text = s.user_id)"
    )
    op.execute(
        "ALTER TABLE cultivation_sessions ALTER COLUMN user_id TYPE integer USING user_id::integer"
    )
    op.create_foreign_key(
        "fk_cultivation_sessions_user_id_users",
        "cultivation_sessions",
        "users",
        ["user_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.execute(
        "ALTER TABLE cultivation_sessions ALTER COLUMN planting_date TYPE date "
        "USING planting_date::date"
    )
    op.execute(
        "ALTER TABLE cultivation_tasks ALTER COLUMN scheduled_date TYPE date "
        "USING scheduled_date::date"
    )


def downgrade() -> None:
    # Rows deleted by upgrade() (sessions without an owner) do not come back, and a deleted
    # account keeps the role Trader instead of getting Visitor back.
    op.execute(
        "ALTER TABLE cultivation_tasks ALTER COLUMN scheduled_date TYPE varchar(16) "
        "USING to_char(scheduled_date, 'YYYY-MM-DD')"
    )
    op.execute(
        "ALTER TABLE cultivation_sessions ALTER COLUMN planting_date TYPE varchar(16) "
        "USING to_char(planting_date, 'YYYY-MM-DD')"
    )
    op.drop_constraint(
        "fk_cultivation_sessions_user_id_users", "cultivation_sessions", type_="foreignkey"
    )
    op.execute(
        "ALTER TABLE cultivation_sessions ALTER COLUMN user_id TYPE varchar(64) "
        "USING user_id::varchar"
    )

    for table, name, _ in reversed(CHECKS):
        op.drop_constraint(name, table, type_="check")

    for table, column, _, _ in NUMERIC:
        op.execute(
            f"ALTER TABLE {table} ALTER COLUMN {column} TYPE double precision "
            f"USING {column}::double precision"
        )

    op.execute("ALTER TABLE users ALTER COLUMN role TYPE varchar(32) USING role::text")
    op.execute("DROP TYPE user_role")
    op.execute("CREATE TYPE user_role AS ENUM ('Admin', 'Land Owner', 'Trader', 'Visitor')")
    op.execute("ALTER TABLE users ALTER COLUMN role TYPE user_role USING role::user_role")
    op.execute("ALTER TABLE users ALTER COLUMN role SET DEFAULT 'Visitor'")
    op.add_column(
        "users",
        sa.Column("must_change_password", sa.Boolean(), nullable=False, server_default="false"),
    )
