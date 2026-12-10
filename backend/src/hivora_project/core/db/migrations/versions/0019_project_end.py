"""project end

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-10 18:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # The day the project ends, if set. A plain ADD COLUMN (see 0015).
    op.add_column("project", sa.Column("end_date", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("project", "end_date")
