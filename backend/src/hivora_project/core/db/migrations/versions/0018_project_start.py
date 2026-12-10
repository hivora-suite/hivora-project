"""project start

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-10 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # The day the project starts. A plain ADD COLUMN (see 0015), so a placeholder default;
    # existing projects start on their creation day, set row by row to stay portable.
    op.add_column(
        "project",
        sa.Column("start_date", sa.Date(), nullable=False, server_default="2000-01-01"),
    )
    project = sa.table(
        "project",
        sa.column("id", sa.Integer()),
        sa.column("created_at", sa.DateTime()),
        sa.column("start_date", sa.Date()),
    )
    bind = op.get_bind()
    for pid, created in bind.execute(sa.select(project.c.id, project.c.created_at)).all():
        bind.execute(project.update().where(project.c.id == pid).values(start_date=created.date()))


def downgrade() -> None:
    op.drop_column("project", "start_date")
