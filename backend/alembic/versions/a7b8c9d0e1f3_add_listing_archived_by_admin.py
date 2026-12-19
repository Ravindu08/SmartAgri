"""Add marketplace_listings.archived_by_admin: the owner cannot restore these

Revision ID: a7b8c9d0e1f3
Revises: z6a7b8c9d0e1
Create Date: 2026-12-13
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a7b8c9d0e1f3"
down_revision: Union[str, None] = "z6a7b8c9d0e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "marketplace_listings",
        sa.Column("archived_by_admin", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    # Listings an admin archived before this column existed: the activity log
    # says which. Only those still archived are marked.
    op.execute("""
        UPDATE marketplace_listings SET archived_by_admin = TRUE
        WHERE status = 'Archived' AND CAST(id AS TEXT) IN (
            SELECT details FROM user_activity WHERE action = 'admin_archive_listing'
        )
    """)


def downgrade() -> None:
    op.drop_column("marketplace_listings", "archived_by_admin")
