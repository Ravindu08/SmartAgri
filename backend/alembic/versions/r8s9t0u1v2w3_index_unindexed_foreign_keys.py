"""index four foreign keys that had no index

Revision ID: r8s9t0u1v2w3
Revises: q7r8s9t0u1v2
"""

from alembic import op

revision = "r8s9t0u1v2w3"
down_revision = "q7r8s9t0u1v2"
branch_labels = None
depends_on = None

INDEXES = [
    ("ix_cultivation_sessions_farm_id", "cultivation_sessions", "farm_id"),
    (
        "ix_marketplace_negotiation_messages_sender_id",
        "marketplace_negotiation_messages",
        "sender_id",
    ),
    ("ix_ratings_rater_id", "ratings", "rater_id"),
    ("ix_user_activity_actor_id", "user_activity", "actor_id"),
]


def upgrade() -> None:
    for name, table, column in INDEXES:
        op.create_index(name, table, [column], if_not_exists=True)


def downgrade() -> None:
    for name, table, _ in reversed(INDEXES):
        op.drop_index(name, table_name=table, if_exists=True)
