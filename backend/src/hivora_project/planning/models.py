"""Calendar events, and the WBS and Gantt plan of a project (D41): neither is a card."""

from datetime import date

from sqlalchemy import CheckConstraint, Date, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from hivora_project.core.db.base import Base


class CalendarEvent(Base):
    """A project's event, or a personal one (``owner_id``) that only its owner sees."""

    __tablename__ = "calendar_event"
    __table_args__ = (
        CheckConstraint("(project_id IS NULL) <> (owner_id IS NULL)", name="one_scope"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int | None] = mapped_column(
        ForeignKey("project.id", ondelete="CASCADE"), index=True
    )
    owner_id: Mapped[int | None] = mapped_column(
        ForeignKey("user.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    # Wall-clock HH:MM shared by the team's instance; both None for a whole-day event.
    start_time: Mapped[str | None] = mapped_column(String(5))
    end_time: Mapped[str | None] = mapped_column(String(5))
    color: Mapped[str] = mapped_column(String(10))
    note: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[int | None] = mapped_column(ForeignKey("user.id", ondelete="SET NULL"))


class PlanItem(Base):
    """A line of the WBS and the Gantt: a phase (root), a step (in a phase) or a milestone
    (root or in a phase). Steps have both dates or none; a milestone has one day."""

    __tablename__ = "plan_item"
    __table_args__ = (CheckConstraint("kind IN ('phase', 'step', 'milestone')", name="kind"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("project.id", ondelete="CASCADE"), index=True
    )
    parent_id: Mapped[int | None] = mapped_column(
        ForeignKey("plan_item.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(10))
    title: Mapped[str] = mapped_column(String(200))
    position: Mapped[int]
    frequency: Mapped[float] = mapped_column(Float, default=1)
    hypotheses: Mapped[str] = mapped_column(Text, default="")
    start_date: Mapped[date | None] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date)


class PlanLink(Base):
    """A finish-to-start dependency: ``to`` starts after ``from`` ends."""

    __tablename__ = "plan_link"

    from_id: Mapped[int] = mapped_column(
        ForeignKey("plan_item.id", ondelete="CASCADE"), primary_key=True
    )
    to_id: Mapped[int] = mapped_column(
        ForeignKey("plan_item.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class PlanPerson(Base):
    """A column of hours in the WBS: a project member, or a free name (no account)."""

    __tablename__ = "plan_person"
    __table_args__ = (CheckConstraint("(user_id IS NULL) <> (name IS NULL)", name="who"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("project.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[int | None] = mapped_column(ForeignKey("user.id", ondelete="CASCADE"))
    name: Mapped[str | None] = mapped_column(String(100))
    position: Mapped[int]


class PlanEffort(Base):
    __tablename__ = "plan_effort"

    item_id: Mapped[int] = mapped_column(
        ForeignKey("plan_item.id", ondelete="CASCADE"), primary_key=True
    )
    person_id: Mapped[int] = mapped_column(
        ForeignKey("plan_person.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    hours: Mapped[float] = mapped_column(Float)


class PlanSetting(Base):
    __tablename__ = "plan_setting"

    project_id: Mapped[int] = mapped_column(
        ForeignKey("project.id", ondelete="CASCADE"), primary_key=True
    )
    hours_per_day: Mapped[float] = mapped_column(Float)
