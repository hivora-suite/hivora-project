"""WBS and Gantt routes (/api/v1/projects/{id}/plan). Roles are checked by the service;
every change answers 204 and the client reads the whole plan again (a date pushes others)."""

from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, StringConstraints

from hivora_project.planning.plan import Plan
from hivora_project.project.api import actor
from hivora_project.task.api import Title
from hivora_project.web.deps import Member, RuntimeDep

router = APIRouter(tags=["plan"])

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Hypotheses = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
Hours = Annotated[float, Field(ge=0, le=100_000)]


class PersonOut(BaseModel):
    id: int
    user_id: int | None
    name: str


class ItemOut(BaseModel):
    id: int
    parent_id: int | None
    kind: Literal["phase", "step", "milestone"]
    title: str
    frequency: float
    hypotheses: str
    start_date: date | None
    end_date: date | None
    hours: dict[int, float]  # person -> hours


class LinkOut(BaseModel):
    from_id: int
    to_id: int


class PlanOut(BaseModel):
    """Items in order: phases and root milestones by position, each line's children after it
    in the client's tree (``parent_id``)."""

    hours_per_day: float
    people: list[PersonOut]
    items: list[ItemOut]
    links: list[LinkOut]


class SettingIn(BaseModel):
    hours_per_day: Annotated[float, Field(gt=0, le=24)]


class ItemIn(BaseModel):
    kind: Literal["phase", "step", "milestone"]
    title: Title
    parent_id: int | None = None
    start_date: date | None = None
    end_date: date | None = None


class ItemUpdateIn(BaseModel):
    title: Title | None = None
    frequency: Annotated[float, Field(ge=0, le=10_000)] | None = None
    hypotheses: Hypotheses | None = None
    start_date: date | None = None
    end_date: date | None = None
    position: Annotated[int, Field(ge=0)] | None = None


class PersonIn(BaseModel):
    """A project member (``user_id``) or a free name."""

    user_id: int | None = None
    name: Name | None = None


class RenameIn(BaseModel):
    name: Name


class HoursIn(BaseModel):
    hours: Hours


class LinkIn(BaseModel):
    from_id: int
    to_id: int


class CreatedOut(BaseModel):
    id: int


def plan_out(plan: Plan) -> PlanOut:
    return PlanOut(
        hours_per_day=plan.hours_per_day,
        people=[PersonOut(id=p.id, user_id=p.user_id, name=p.name) for p in plan.people],
        items=[
            ItemOut(
                id=i.id,
                parent_id=i.parent_id,
                kind=i.kind,  # type: ignore[arg-type]
                title=i.title,
                frequency=i.frequency,
                hypotheses=i.hypotheses,
                start_date=i.start_date,
                end_date=i.end_date,
                hours=plan.hours.get(i.id, {}),
            )
            for i in plan.items
        ],
        links=[LinkOut(from_id=l.from_id, to_id=l.to_id) for l in plan.links],  # noqa: E741
    )


@router.get("/{project_id}/plan")
async def get_plan(project_id: int, principal: Member, rt: RuntimeDep) -> PlanOut:
    return plan_out(await rt.plan.get(actor(principal), project_id))


@router.put("/{project_id}/plan/settings", status_code=204)
async def set_settings(project_id: int, body: SettingIn, principal: Member, rt: RuntimeDep) -> None:
    await rt.plan.set_hours_per_day(actor(principal), project_id, body.hours_per_day)


@router.post("/{project_id}/plan/items", status_code=201)
async def add_item(project_id: int, body: ItemIn, principal: Member, rt: RuntimeDep) -> CreatedOut:
    return CreatedOut(id=await rt.plan.add_item(actor(principal), project_id, **body.model_dump()))


@router.patch("/{project_id}/plan/items/{item_id}", status_code=204)
async def update_item(
    project_id: int, item_id: int, body: ItemUpdateIn, principal: Member, rt: RuntimeDep
) -> None:
    # null clears a step's dates; the other fields are left as they are when null.
    changes = {
        k: v
        for k, v in body.model_dump(exclude_unset=True).items()
        if v is not None or k in ("start_date", "end_date")
    }
    await rt.plan.update_item(actor(principal), project_id, item_id, changes)


@router.delete("/{project_id}/plan/items/{item_id}", status_code=204)
async def delete_item(project_id: int, item_id: int, principal: Member, rt: RuntimeDep) -> None:
    await rt.plan.delete_item(actor(principal), project_id, item_id)


@router.put("/{project_id}/plan/items/{item_id}/hours/{person_id}", status_code=204)
async def set_hours(
    project_id: int, item_id: int, person_id: int, body: HoursIn, principal: Member, rt: RuntimeDep
) -> None:
    await rt.plan.set_hours(actor(principal), project_id, item_id, person_id, body.hours)


@router.post("/{project_id}/plan/people", status_code=201)
async def add_person(
    project_id: int, body: PersonIn, principal: Member, rt: RuntimeDep
) -> CreatedOut:
    person = await rt.plan.add_person(
        actor(principal), project_id, user_id=body.user_id, name=body.name
    )
    return CreatedOut(id=person)


@router.patch("/{project_id}/plan/people/{person_id}", status_code=204)
async def rename_person(
    project_id: int, person_id: int, body: RenameIn, principal: Member, rt: RuntimeDep
) -> None:
    await rt.plan.rename_person(actor(principal), project_id, person_id, body.name)


@router.delete("/{project_id}/plan/people/{person_id}", status_code=204)
async def delete_person(project_id: int, person_id: int, principal: Member, rt: RuntimeDep) -> None:
    await rt.plan.delete_person(actor(principal), project_id, person_id)


@router.post("/{project_id}/plan/links", status_code=204)
async def link(project_id: int, body: LinkIn, principal: Member, rt: RuntimeDep) -> None:
    await rt.plan.link(actor(principal), project_id, body.from_id, body.to_id)


@router.delete("/{project_id}/plan/links/{from_id}/{to_id}", status_code=204)
async def unlink(
    project_id: int, from_id: int, to_id: int, principal: Member, rt: RuntimeDep
) -> None:
    await rt.plan.unlink(actor(principal), project_id, from_id, to_id)
