"""the language a user is written to in

Revision ID: v2w3x4y5z6a7
Revises: u1v2w3x4y5z6
"""

import sqlalchemy as sa
from alembic import op

revision = "v2w3x4y5z6a7"
down_revision = "u1v2w3x4y5z6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users", sa.Column("language", sa.String(length=2), nullable=False, server_default="en")
    )


def downgrade() -> None:
    op.drop_column("users", "language")
