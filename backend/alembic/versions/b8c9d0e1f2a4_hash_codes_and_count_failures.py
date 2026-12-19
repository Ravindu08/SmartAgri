"""Store e-mail codes and reset tokens hashed; count wrong codes and wrong passwords

Revision ID: b8c9d0e1f2a4
Revises: a7b8c9d0e1f3
Create Date: 2026-12-19
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "b8c9d0e1f2a4"
down_revision: Union[str, None] = "a7b8c9d0e1f3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("code_failed_attempts", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "users",
        sa.Column("login_failed_attempts", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "users", sa.Column("login_locked_until", sa.DateTime(timezone=True), nullable=True)
    )
    # Codes and links already sent were stored as typed. They cannot be turned into
    # hashes, so every pending one is dropped: people ask for a new code or link.
    # A new address waiting for its code is dropped with it.
    op.execute("""
        UPDATE users SET
            email_verification_token = NULL,
            email_code_expires = NULL,
            reset_token = NULL,
            reset_token_expires = NULL,
            pending_email = NULL
    """)


def downgrade() -> None:
    # Codes dropped by upgrade() do not come back; the hashes left now would only
    # sit unused where the old code expects the plain value, so they go too.
    op.execute("""
        UPDATE users SET
            email_verification_token = NULL,
            email_code_expires = NULL,
            reset_token = NULL,
            reset_token_expires = NULL,
            pending_email = NULL
    """)
    op.drop_column("users", "login_locked_until")
    op.drop_column("users", "login_failed_attempts")
    op.drop_column("users", "code_failed_attempts")
