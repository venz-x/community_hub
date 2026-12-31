"""add_email_password_auth

Revision ID: 8c4d2e9f1a3b
Revises: f73aa4a2ee75
Create Date: 2026-12-31 07:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "8c4d2e9f1a3b"
down_revision: Union[str, Sequence[str], None] = "f73aa4a2ee75"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column(
        "users",
        "google_sub",
        existing_type=sa.String(length=255),
        nullable=True,
    )
    op.add_column(
        "users",
        sa.Column("password_hash", sa.String(length=255), nullable=True),
    )
    op.create_check_constraint(
        op.f("ck_users_auth_method_present"),
        "users",
        "google_sub IS NOT NULL OR password_hash IS NOT NULL",
    )
    op.execute(
        sa.text(
            "UPDATE users "
            "SET email = lower(btrim(email)) "
            "WHERE email <> lower(btrim(email))"
        )
    )
    op.create_index(
        "uq_users_email_lower",
        "users",
        [sa.text("lower(email)")],
        unique=True,
    )


def downgrade() -> None:
    bind = op.get_bind()
    password_only_count = bind.execute(
        sa.text("SELECT count(*) FROM users WHERE google_sub IS NULL")
    ).scalar_one()
    if password_only_count > 0:
        raise RuntimeError(
            "Cannot downgrade add_email_password_auth while "
            f"{password_only_count} password-only user(s) exist with google_sub IS NULL."
        )

    op.drop_index("uq_users_email_lower", table_name="users")
    op.drop_constraint(
        op.f("ck_users_auth_method_present"),
        "users",
        type_="check",
    )
    op.drop_column("users", "password_hash")
    op.alter_column(
        "users",
        "google_sub",
        existing_type=sa.String(length=255),
        nullable=False,
    )
