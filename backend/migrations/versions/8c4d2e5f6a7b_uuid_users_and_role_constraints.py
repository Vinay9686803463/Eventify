"""uuid users, normalized emails and role constraints

Revision ID: 8c4d2e5f6a7b
Revises: 3ae253bd2654
Create Date: 2026-12-08 00:10:00.000000

This migration is intentionally written as a safe forward migration:

* legacy ``attendee`` users become ``customer`` users;
* emails are normalized before the new check constraint is added;
* the integer surrogate key is replaced by a UUID while preserving rows;
* database-level role and email validation is added;
* ``updated_at`` is maintained by a trigger for direct SQL updates.

It has not been applied to Neon. Review and apply it manually with
``python -m alembic upgrade head`` after taking a backup.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "8c4d2e5f6a7b"
down_revision: Union[str, Sequence[str], None] = "3ae253bd2654"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Apply the forward schema changes."""
    # Normalize legacy values before enforcing the new constraints.
    op.execute(
        """
        UPDATE users
        SET role = 'customer'
        WHERE role IS NULL
           OR role NOT IN ('customer', 'organizer', 'admin')
        """
    )
    op.execute("UPDATE users SET email = lower(trim(email))")

    # Fail loudly rather than silently discarding rows if normalization
    # produced duplicate email addresses.
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1
                FROM users
                GROUP BY email
                HAVING count(*) > 1
            ) THEN
                RAISE EXCEPTION
                    'Cannot normalize emails: duplicate addresses exist';
            END IF;
        END
        $$;
        """
    )

    op.alter_column(
        "users",
        "role",
        existing_type=sa.String(length=30),
        server_default="customer",
        existing_nullable=False,
    )

    op.create_check_constraint(
        "ck_users_role_valid",
        "users",
        "role IN ('customer', 'organizer', 'admin')",
    )
    op.create_check_constraint(
        "ck_users_email_normalized",
        "users",
        "email = lower(trim(email))",
    )

    # Replace the integer surrogate key with a UUID without losing rows.
    op.add_column(
        "users",
        sa.Column(
            "id_uuid",
            postgresql.UUID(as_uuid=True),
            nullable=True,
        ),
    )
    op.execute("UPDATE users SET id_uuid = gen_random_uuid() WHERE id_uuid IS NULL")
    op.alter_column(
        "users",
        "id_uuid",
        existing_type=postgresql.UUID(as_uuid=True),
        nullable=False,
    )
    op.drop_constraint("users_pkey", "users", type_="primary")
    op.drop_column("users", "id")
    op.alter_column(
        "users",
        "id_uuid",
        new_column_name="id",
        existing_type=postgresql.UUID(as_uuid=True),
    )
    op.create_primary_key("users_pkey", "users", ["id"])

    # Keep updated_at accurate even for direct SQL updates that do not go
    # through SQLAlchemy's ``onupdate`` hook.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION set_users_updated_at()
        RETURNS TRIGGER AS $$
        BEGIN
            NEW.updated_at = now();
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_users_set_updated_at
        BEFORE UPDATE ON users
        FOR EACH ROW
        EXECUTE FUNCTION set_users_updated_at();
        """
    )


def downgrade() -> None:
    """Best-effort downgrade.

    UUID values cannot be mapped back to their original integer identifiers,
    so new sequential integers are assigned. This is inherently lossy and
    should only be used in development.
    """
    op.execute("DROP TRIGGER IF EXISTS trg_users_set_updated_at ON users")
    op.execute("DROP FUNCTION IF EXISTS set_users_updated_at()")

    op.drop_constraint(
        "ck_users_email_normalized",
        "users",
        type_="check",
    )
    op.drop_constraint("ck_users_role_valid", "users", type_="check")

    op.execute("ALTER TABLE users ADD COLUMN id_int SERIAL")
    op.drop_constraint("users_pkey", "users", type_="primary")
    op.drop_column("users", "id")
    op.alter_column(
        "users",
        "id_int",
        new_column_name="id",
        existing_type=sa.Integer(),
    )
    op.execute("ALTER SEQUENCE users_id_int_seq RENAME TO users_id_seq")
    op.create_primary_key("users_pkey", "users", ["id"])

    op.execute("UPDATE users SET role = 'attendee'")
    op.alter_column(
        "users",
        "role",
        existing_type=sa.String(length=30),
        server_default="attendee",
        existing_nullable=False,
    )
