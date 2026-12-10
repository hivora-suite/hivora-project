"""wbs and gantt

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-08 14:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "plan_item",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("parent_id", sa.Integer(), nullable=True),
        sa.Column("kind", sa.String(length=10), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("frequency", sa.Float(), nullable=False),
        sa.Column("hypotheses", sa.Text(), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=True),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.CheckConstraint(
            "kind IN ('phase', 'step', 'milestone')", name=op.f("ck_plan_item_kind")
        ),
        sa.ForeignKeyConstraint(
            ["parent_id"],
            ["plan_item.id"],
            name=op.f("fk_plan_item_parent_id_plan_item"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["project.id"],
            name=op.f("fk_plan_item_project_id_project"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_plan_item")),
    )
    with op.batch_alter_table("plan_item", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_plan_item_parent_id"), ["parent_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_plan_item_project_id"), ["project_id"], unique=False)

    op.create_table(
        "plan_person",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("name", sa.String(length=100), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.CheckConstraint("(user_id IS NULL) <> (name IS NULL)", name=op.f("ck_plan_person_who")),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["project.id"],
            name=op.f("fk_plan_person_project_id_project"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["user.id"], name=op.f("fk_plan_person_user_id_user"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_plan_person")),
    )
    with op.batch_alter_table("plan_person", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_plan_person_project_id"), ["project_id"], unique=False)

    op.create_table(
        "plan_setting",
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("hours_per_day", sa.Float(), nullable=False),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["project.id"],
            name=op.f("fk_plan_setting_project_id_project"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("project_id", name=op.f("pk_plan_setting")),
    )
    op.create_table(
        "plan_effort",
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.Column("person_id", sa.Integer(), nullable=False),
        sa.Column("hours", sa.Float(), nullable=False),
        sa.ForeignKeyConstraint(
            ["item_id"],
            ["plan_item.id"],
            name=op.f("fk_plan_effort_item_id_plan_item"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["person_id"],
            ["plan_person.id"],
            name=op.f("fk_plan_effort_person_id_plan_person"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("item_id", "person_id", name=op.f("pk_plan_effort")),
    )
    with op.batch_alter_table("plan_effort", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_plan_effort_person_id"), ["person_id"], unique=False)

    op.create_table(
        "plan_link",
        sa.Column("from_id", sa.Integer(), nullable=False),
        sa.Column("to_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["from_id"],
            ["plan_item.id"],
            name=op.f("fk_plan_link_from_id_plan_item"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["to_id"],
            ["plan_item.id"],
            name=op.f("fk_plan_link_to_id_plan_item"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("from_id", "to_id", name=op.f("pk_plan_link")),
    )
    with op.batch_alter_table("plan_link", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_plan_link_to_id"), ["to_id"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("plan_link", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_plan_link_to_id"))

    op.drop_table("plan_link")
    with op.batch_alter_table("plan_effort", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_plan_effort_person_id"))

    op.drop_table("plan_effort")
    op.drop_table("plan_setting")
    with op.batch_alter_table("plan_person", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_plan_person_project_id"))

    op.drop_table("plan_person")
    with op.batch_alter_table("plan_item", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_plan_item_project_id"))
        batch_op.drop_index(batch_op.f("ix_plan_item_parent_id"))

    op.drop_table("plan_item")
