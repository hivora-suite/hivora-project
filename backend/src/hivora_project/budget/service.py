"""A project's budget (D45): managers only. Hours are the WBS's, read through Planning; totals
are computed by the client from the plan and this budget."""

import base64
import binascii
import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from hivora_project.budget.models import BudgetLine, BudgetRate, BudgetSetting, Company
from hivora_project.core.errors import NotFoundError, ValidationError
from hivora_project.member.access import Actor
from hivora_project.member.models import ProjectRole
from hivora_project.planning.models import PlanPerson
from hivora_project.project.service import open_project

DEFAULTS: dict[str, object] = {
    "default_rate": 0.0,
    "vat": 20.0,
    "contingency": 0.0,
    "ceiling": None,
    "currency": "EUR",
    "client": "",
    "quote_number": "",
    "validity_days": 30,
    "terms": "",
}
LOGO_BYTES = 256 * 1024
_LOGO = re.compile(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)")


class BudgetLineNotFoundError(NotFoundError):
    code = "budget_line_not_found"


class BudgetPersonNotFoundError(NotFoundError):
    code = "plan_person_not_found"


class LogoError(ValidationError):
    code = "logo"  # not a PNG, JPEG or WebP data URL, or over 256 KB


@dataclass(frozen=True, slots=True)
class Budget:
    setting: dict[str, object]
    rates: dict[int, float]  # WBS column -> hourly rate
    lines: list[BudgetLine]


class BudgetService:
    def __init__(self, *, sessions: async_sessionmaker[AsyncSession]) -> None:
        self.sessions = sessions

    async def get(self, actor: Actor, project_id: int) -> Budget:
        async with self.sessions() as session:
            await _open(session, actor, project_id, writable=False)
            setting = await session.get(BudgetSetting, project_id)
            rates = await session.execute(
                select(BudgetRate.person_id, BudgetRate.rate)
                .join(PlanPerson, PlanPerson.id == BudgetRate.person_id)
                .where(PlanPerson.project_id == project_id)
            )
            lines = await session.scalars(
                select(BudgetLine)
                .where(BudgetLine.project_id == project_id)
                .order_by(BudgetLine.position, BudgetLine.id)
            )
            return Budget(
                {k: getattr(setting, k) if setting else v for k, v in DEFAULTS.items()},
                {p: r for p, r in rates},
                list(lines),
            )

    async def update_setting(
        self, actor: Actor, project_id: int, changes: dict[str, object]
    ) -> None:
        async with self.sessions() as session, session.begin():
            await _open(session, actor, project_id)
            setting = await session.get(BudgetSetting, project_id)
            if setting is None:
                setting = BudgetSetting(project_id=project_id, **DEFAULTS)
                session.add(setting)
            for field, value in changes.items():
                setattr(setting, field, value)

    async def set_rate(
        self, actor: Actor, project_id: int, person_id: int, rate: float | None
    ) -> None:
        """``None``: the column takes the project's default rate again."""
        async with self.sessions() as session, session.begin():
            await _open(session, actor, project_id)
            person = await session.get(PlanPerson, person_id)
            if person is None or person.project_id != project_id:
                raise BudgetPersonNotFoundError(str(person_id))
            found = await session.get(BudgetRate, person_id)
            if rate is None:
                if found:
                    await session.delete(found)
            elif found:
                found.rate = rate
            else:
                session.add(BudgetRate(person_id=person_id, rate=rate))

    async def add_line(self, actor: Actor, project_id: int, fields: dict[str, object]) -> int:
        async with self.sessions() as session, session.begin():
            await _open(session, actor, project_id)
            count = await session.scalars(
                select(BudgetLine.id).where(BudgetLine.project_id == project_id)
            )
            line = BudgetLine(project_id=project_id, position=len(count.all()), **fields)
            session.add(line)
            await session.flush()
            return line.id

    async def update_line(
        self, actor: Actor, project_id: int, line_id: int, changes: dict[str, object]
    ) -> None:
        async with self.sessions() as session, session.begin():
            await _open(session, actor, project_id)
            line = await _line(session, project_id, line_id)
            for field, value in changes.items():
                setattr(line, field, value)

    async def delete_line(self, actor: Actor, project_id: int, line_id: int) -> None:
        async with self.sessions() as session, session.begin():
            await _open(session, actor, project_id)
            await session.delete(await _line(session, project_id, line_id))

    # ---- the instance's identity, on every quote ----

    async def company(self) -> Company:
        async with self.sessions() as session:
            return await session.get(Company, 1) or Company(
                id=1, name="", address="", legal="", logo=None
            )

    async def set_company(self, *, name: str, address: str, legal: str, logo: str | None) -> None:
        """Admin only (checked by the route)."""
        if logo is not None:
            check_logo(logo)
        async with self.sessions() as session, session.begin():
            await session.merge(Company(id=1, name=name, address=address, legal=legal, logo=logo))


def check_logo(logo: str) -> None:
    match = _LOGO.fullmatch(logo)
    try:
        size = len(base64.b64decode(match.group(2), validate=True)) if match else None
    except binascii.Error:
        size = None
    if size is None or size > LOGO_BYTES:
        raise LogoError("a PNG, JPEG or WebP image of at most 256 KB")


async def _open(
    session: AsyncSession, actor: Actor, project_id: int, *, writable: bool = True
) -> None:
    await open_project(session, actor, project_id, ProjectRole.MANAGER, writable=writable)


async def _line(session: AsyncSession, project_id: int, line_id: int) -> BudgetLine:
    line = await session.get(BudgetLine, line_id)
    if line is None or line.project_id != project_id:
        raise BudgetLineNotFoundError(str(line_id))
    return line
