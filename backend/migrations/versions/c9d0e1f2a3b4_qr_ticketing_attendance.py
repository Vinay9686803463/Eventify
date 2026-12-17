"""qr ticketing and attendance audit

Revision ID: c9d0e1f2a3b4
Revises: b7c8d9e0f1a2
Create Date: 2026-12-08 21:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c9d0e1f2a3b4"
down_revision: str | Sequence[str] | None = "b7c8d9e0f1a2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "ticket_checkins",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("ticket_id", sa.Integer(), nullable=False),
        sa.Column("event_id", sa.Integer(), nullable=False),
        sa.Column("registration_id", sa.Integer(), nullable=False),
        sa.Column("checked_in_by", sa.Integer(), nullable=False),
        sa.Column(
            "check_in_method", sa.String(length=30), nullable=False, server_default="qr"
        ),
        sa.Column(
            "status", sa.String(length=30), nullable=False, server_default="checked_in"
        ),
        sa.Column(
            "checked_in_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["checked_in_by"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["registration_id"], ["registrations.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["ticket_id"], ["tickets.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("ticket_id", name="uq_ticket_checkins_ticket_id"),
    )
    op.create_index(
        op.f("ix_ticket_checkins_checked_in_by"),
        "ticket_checkins",
        ["checked_in_by"],
        unique=False,
    )
    op.create_index(
        op.f("ix_ticket_checkins_event_id"),
        "ticket_checkins",
        ["event_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_ticket_checkins_registration_id"),
        "ticket_checkins",
        ["registration_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_ticket_checkins_registration_id"), table_name="ticket_checkins"
    )
    op.drop_index(op.f("ix_ticket_checkins_event_id"), table_name="ticket_checkins")
    op.drop_index(
        op.f("ix_ticket_checkins_checked_in_by"), table_name="ticket_checkins"
    )
    op.drop_table("ticket_checkins")
