"""A project's WBS and Gantt (D41): phases, steps and milestones, the people of the WBS and
their hours, finish-to-start dependencies. Viewers read; contributors and managers change.
Independent of the Kanban: no card is read or written here."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from hivora_project.core.errors import ConflictError, NotFoundError, ValidationError
from hivora_project.member.access import Actor, is_member
from hivora_project.member.models import ProjectRole, User
from hivora_project.planning.models import PlanEffort, PlanItem, PlanLink, PlanPerson, PlanSetting
from hivora_project.project.models import Project
from hivora_project.project.service import check_period, open_project

HOURS_PER_DAY = 7.0


class PlanItemNotFoundError(NotFoundError):
    code = "plan_item_not_found"


class PlanPersonNotFoundError(NotFoundError):
    code = "plan_person_not_found"


class PlanParentError(ValidationError):
    code = "plan_parent"  # a step outside a phase, a phase inside something


class PlanDatesError(ValidationError):
    code = "plan_dates"


class PlanLinkError(ValidationError):
    code = "plan_link"  # a phase, or the same line on both ends


class PlanCycleError(ConflictError):
    code = "plan_cycle"


class PlanPersonError(ValidationError):
    code = "plan_person"  # neither a member nor a name


class PlanPersonTakenError(ConflictError):
    code = "plan_person_taken"


@dataclass(frozen=True, slots=True)
class Person:
    id: int
    user_id: int | None
    name: str  # the member's username, or the free name


@dataclass(frozen=True, slots=True)
class Plan:
    hours_per_day: float
    people: list[Person]
    items: list[PlanItem]
    hours: dict[int, dict[int, float]]  # item -> person -> hours
    links: list[PlanLink]


class PlanService:
    def __init__(self, *, sessions: async_sessionmaker[AsyncSession]) -> None:
        self.sessions = sessions

    async def get(self, actor: Actor, project_id: int) -> Plan:
        async with self.sessions() as session:
            await open_project(session, actor, project_id, ProjectRole.VIEWER, writable=False)
            return await _plan(session, project_id)

    async def set_hours_per_day(self, actor: Actor, project_id: int, value: float) -> None:
        async with self.sessions() as session, session.begin():
            await _writable(session, actor, project_id)
            setting = await session.get(PlanSetting, project_id)
            if setting is None:
                session.add(PlanSetting(project_id=project_id, hours_per_day=value))
            else:
                setting.hours_per_day = value

    # ---- lines ----

    async def add_item(
        self,
        actor: Actor,
        project_id: int,
        *,
        kind: str,
        title: str,
        parent_id: int | None,
        start_date: date | None,
        end_date: date | None,
    ) -> int:
        async with self.sessions() as session, session.begin():
            check_period(await _writable(session, actor, project_id), start_date, end_date)
            parent = await _item(session, project_id, parent_id) if parent_id else None
            if (
                (kind == "phase" and parent)
                or (kind == "step" and not parent)
                or (parent and parent.kind != "phase")
            ):
                raise PlanParentError("a step is in a phase, a phase at the root")
            siblings = await _children(session, project_id, parent_id)
            item = PlanItem(
                project_id=project_id,
                parent_id=parent_id,
                kind=kind,
                title=title,
                position=len(siblings),
                frequency=1,
                hypotheses="",
                start_date=start_date,
                end_date=start_date if kind == "milestone" else end_date,
            )
            _check_dates(item)
            session.add(item)
            await session.flush()
            return item.id

    async def update_item(
        self, actor: Actor, project_id: int, item_id: int, changes: dict[str, object]
    ) -> None:
        """``changes``: only the fields sent. ``position`` reorders the line among its siblings;
        new dates push the lines that depend on it."""
        async with self.sessions() as session, session.begin():
            project = await _writable(session, actor, project_id)
            item = await _item(session, project_id, item_id)
            check_period(project, changes.get("start_date"), changes.get("end_date"))
            position = changes.pop("position", None)
            for field, value in changes.items():
                setattr(item, field, value)
            if item.kind == "milestone":
                item.end_date = item.start_date
            if item.kind == "phase":
                item.start_date = item.end_date = None
            _check_dates(item)
            if isinstance(position, int):
                siblings = await _children(session, project_id, item.parent_id)
                siblings.remove(item)
                siblings.insert(max(0, min(position, len(siblings))), item)
                for i, s in enumerate(siblings):
                    s.position = i
            if "start_date" in changes or "end_date" in changes:
                await _push(session, project_id, item)

    async def delete_item(self, actor: Actor, project_id: int, item_id: int) -> None:
        async with self.sessions() as session, session.begin():
            await _writable(session, actor, project_id)
            item = await _item(session, project_id, item_id)
            await session.delete(item)  # its steps, hours and dependencies cascade
            await session.flush()
            for i, s in enumerate(await _children(session, project_id, item.parent_id)):
                s.position = i

    # ---- people and hours ----

    async def add_person(
        self, actor: Actor, project_id: int, *, user_id: int | None, name: str | None
    ) -> int:
        async with self.sessions() as session, session.begin():
            await _writable(session, actor, project_id)
            people = await _people(session, project_id)
            if user_id is not None:
                if not await is_member(session, project_id, user_id):
                    raise PlanPersonNotFoundError(str(user_id))
                if any(p.user_id == user_id for p in people):
                    raise PlanPersonTakenError("this member already has a column")
                name = None
            elif not name:
                raise PlanPersonError("a member or a name")
            person = PlanPerson(
                project_id=project_id, user_id=user_id, name=name, position=len(people)
            )
            session.add(person)
            await session.flush()
            return person.id

    async def rename_person(self, actor: Actor, project_id: int, person_id: int, name: str) -> None:
        async with self.sessions() as session, session.begin():
            await _writable(session, actor, project_id)
            person = await _person(session, project_id, person_id)
            if person.user_id is not None:
                raise PlanPersonTakenError("a member's column takes the member's name")
            person.name = name

    async def delete_person(self, actor: Actor, project_id: int, person_id: int) -> None:
        async with self.sessions() as session, session.begin():
            await _writable(session, actor, project_id)
            person = await _person(session, project_id, person_id)
            await session.delete(person)  # its hours cascade
            await session.flush()
            for i, p in enumerate(await _people(session, project_id)):
                p.position = i

    async def set_hours(
        self, actor: Actor, project_id: int, item_id: int, person_id: int, hours: float
    ) -> None:
        """0 clears the cell. Only a step carries hours."""
        async with self.sessions() as session, session.begin():
            await _writable(session, actor, project_id)
            item = await _item(session, project_id, item_id)
            await _person(session, project_id, person_id)
            if item.kind != "step":
                raise PlanParentError("only a step has hours")
            effort = await session.get(PlanEffort, (item_id, person_id))
            if hours == 0:
                if effort is not None:
                    await session.delete(effort)
            elif effort is None:
                session.add(PlanEffort(item_id=item_id, person_id=person_id, hours=hours))
            else:
                effort.hours = hours

    # ---- dependencies ----

    async def link(self, actor: Actor, project_id: int, from_id: int, to_id: int) -> None:
        async with self.sessions() as session, session.begin():
            await _writable(session, actor, project_id)
            before = await _item(session, project_id, from_id)
            after = await _item(session, project_id, to_id)
            if from_id == to_id or "phase" in (before.kind, after.kind):
                raise PlanLinkError("a dependency joins two steps or milestones")
            if await session.get(PlanLink, (from_id, to_id)) is not None:
                return
            successors = await _successors(session, project_id)
            seen, stack = set(), [to_id]
            while stack:  # from_id reachable from to_id: the new link would close a loop
                current = stack.pop()
                if current == from_id:
                    raise PlanCycleError("this dependency would make a loop")
                if current not in seen:
                    seen.add(current)
                    stack.extend(successors[current])
            session.add(PlanLink(from_id=from_id, to_id=to_id))
            await session.flush()
            await _push(session, project_id, before)

    async def unlink(self, actor: Actor, project_id: int, from_id: int, to_id: int) -> None:
        async with self.sessions() as session, session.begin():
            await _writable(session, actor, project_id)
            await _item(session, project_id, from_id)
            await session.execute(
                delete(PlanLink).where(PlanLink.from_id == from_id, PlanLink.to_id == to_id)
            )


async def _writable(session: AsyncSession, actor: Actor, project_id: int) -> Project:
    return (await open_project(session, actor, project_id, ProjectRole.CONTRIBUTOR)).project


async def _item(session: AsyncSession, project_id: int, item_id: int | None) -> PlanItem:
    item = await session.get(PlanItem, item_id) if item_id else None
    if item is None or item.project_id != project_id:
        raise PlanItemNotFoundError(str(item_id))
    return item


async def _person(session: AsyncSession, project_id: int, person_id: int) -> PlanPerson:
    person = await session.get(PlanPerson, person_id)
    if person is None or person.project_id != project_id:
        raise PlanPersonNotFoundError(str(person_id))
    return person


async def _children(
    session: AsyncSession, project_id: int, parent_id: int | None
) -> list[PlanItem]:
    rows = await session.scalars(
        select(PlanItem)
        .where(
            PlanItem.project_id == project_id,
            PlanItem.parent_id.is_(None) if parent_id is None else PlanItem.parent_id == parent_id,
        )
        .order_by(PlanItem.position, PlanItem.id)
    )
    return list(rows)


async def _people(session: AsyncSession, project_id: int) -> list[PlanPerson]:
    rows = await session.scalars(
        select(PlanPerson)
        .where(PlanPerson.project_id == project_id)
        .order_by(PlanPerson.position, PlanPerson.id)
    )
    return list(rows)


async def _successors(session: AsyncSession, project_id: int) -> dict[int, list[int]]:
    rows = await session.execute(
        select(PlanLink.from_id, PlanLink.to_id)
        .join(PlanItem, PlanItem.id == PlanLink.from_id)
        .where(PlanItem.project_id == project_id)
    )
    found: dict[int, list[int]] = defaultdict(list)
    for a, b in rows:
        found[a].append(b)
    return found


def _check_dates(item: PlanItem) -> None:
    if item.kind == "step" and (item.start_date is None) != (item.end_date is None):
        raise PlanDatesError("a step has both dates or none")
    if item.start_date and item.end_date and item.end_date < item.start_date:
        raise PlanDatesError("a line cannot end before it starts")


async def _push(session: AsyncSession, project_id: int, moved: PlanItem) -> None:
    """Every line after ``moved`` starts the day after its predecessors end, keeping its length.
    Undated lines do not constrain and are not moved; the graph has no cycle."""
    successors = await _successors(session, project_id)
    queue = [moved]
    while queue:
        before = queue.pop(0)
        if before.end_date is None:
            continue
        for after_id in successors[before.id]:
            after = await session.get(PlanItem, after_id)
            if after is None or after.start_date is None or after.start_date > before.end_date:
                continue
            shift = before.end_date + timedelta(days=1) - after.start_date
            after.start_date += shift
            after.end_date = (after.end_date or after.start_date) + shift
            if after.kind == "milestone":
                after.end_date = after.start_date
            queue.append(after)


async def _plan(session: AsyncSession, project_id: int) -> Plan:
    setting = await session.get(PlanSetting, project_id)
    people = await _people(session, project_id)
    names = dict(
        (
            await session.execute(
                select(User.id, User.username).where(
                    User.id.in_([p.user_id for p in people if p.user_id])
                )
            )
        ).all()
    )
    items = list(
        await session.scalars(
            select(PlanItem)
            .where(PlanItem.project_id == project_id)
            .order_by(PlanItem.position, PlanItem.id)
        )
    )
    hours: dict[int, dict[int, float]] = defaultdict(dict)
    efforts = await session.scalars(
        select(PlanEffort).join(PlanItem).where(PlanItem.project_id == project_id)
    )
    for e in efforts:
        hours[e.item_id][e.person_id] = e.hours
    links = await session.scalars(
        select(PlanLink)
        .join(PlanItem, PlanItem.id == PlanLink.from_id)
        .where(PlanItem.project_id == project_id)
    )
    return Plan(
        hours_per_day=setting.hours_per_day if setting else HOURS_PER_DAY,
        people=[
            Person(p.id, p.user_id, names.get(p.user_id, "") if p.user_id else p.name or "")
            for p in people
        ],
        items=items,
        hours=dict(hours),
        links=list(links),
    )
