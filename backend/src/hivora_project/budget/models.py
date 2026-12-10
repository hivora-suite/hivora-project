"""Budget tables (D45). Hours come from the WBS (Planning); only the prices live here."""

from sqlalchemy import Boolean, CheckConstraint, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from hivora_project.core.db.base import Base


class BudgetSetting(Base):
    """A project's budget parameters; absent until first changed (defaults in the service)."""

    __tablename__ = "budget_setting"

    project_id: Mapped[int] = mapped_column(
        ForeignKey("project.id", ondelete="CASCADE"), primary_key=True
    )
    default_rate: Mapped[float] = mapped_column(Float)
    vat: Mapped[float] = mapped_column(Float)  # percent
    contingency: Mapped[float] = mapped_column(Float)  # percent of the labour
    ceiling: Mapped[float | None] = mapped_column(Float)
    currency: Mapped[str] = mapped_column(String(3))
    client: Mapped[str] = mapped_column(Text)
    quote_number: Mapped[str] = mapped_column(String(50))
    validity_days: Mapped[int] = mapped_column(Integer)
    terms: Mapped[str] = mapped_column(Text)


class BudgetRate(Base):
    """The hourly rate of one WBS column, in place of the project's default rate."""

    __tablename__ = "budget_rate"

    person_id: Mapped[int] = mapped_column(
        ForeignKey("plan_person.id", ondelete="CASCADE"), primary_key=True
    )
    rate: Mapped[float] = mapped_column(Float)


class BudgetLine(Base):
    """A priced item beside the labour: hardware, licence, subscription..."""

    __tablename__ = "budget_line"
    __table_args__ = (CheckConstraint("cadence IN ('once', 'month', 'year')", name="cadence"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("project.id", ondelete="CASCADE"), index=True
    )
    category: Mapped[str] = mapped_column(String(100))
    label: Mapped[str] = mapped_column(String(200))
    quantity: Mapped[float] = mapped_column(Float)
    unit_price: Mapped[float] = mapped_column(Float)
    cadence: Mapped[str] = mapped_column(String(5))
    included: Mapped[bool] = mapped_column(Boolean)
    note: Mapped[str] = mapped_column(Text)
    position: Mapped[int]


class Company(Base):
    """The instance's identity on quotes: a single row, id 1."""

    __tablename__ = "company"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    address: Mapped[str] = mapped_column(Text)
    legal: Mapped[str] = mapped_column(Text)
    logo: Mapped[str | None] = mapped_column(Text)  # data URL, PNG/JPEG/WebP, at most 256 KB
