"""Budget routes (/api/v1/projects/{id}/budget, managers) and the instance's identity
(/api/v1/company: read by every account, changed by the admin)."""

from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, StringConstraints

from hivora_project.budget.service import Budget
from hivora_project.project.api import actor
from hivora_project.web.deps import Admin, Member, RuntimeDep

router = APIRouter(tags=["budget"])
company_router = APIRouter(tags=["company"])


Text50 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=50)]
Text100 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]
Text200 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
Text1000 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)]
Text2000 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
Text5000 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Currency = Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")]
Days = Annotated[int, Field(ge=0, le=3650)]
Quantity = Annotated[float, Field(ge=0, le=1e9)]
Money = Annotated[float, Field(ge=0, le=1e12)]
Percent = Annotated[float, Field(ge=0, le=1000)]
Cadence = Literal["once", "month", "year"]


class SettingFields(BaseModel):
    default_rate: Money
    vat: Percent
    contingency: Percent
    ceiling: Money | None
    currency: Currency
    client: Text2000
    quote_number: Text50
    validity_days: Days
    terms: Text5000


class SettingIn(BaseModel):
    """Only the fields sent change; ``ceiling: null`` removes the ceiling."""

    default_rate: Money | None = None
    vat: Percent | None = None
    contingency: Percent | None = None
    ceiling: Money | None = None
    currency: Currency | None = None
    client: Text2000 | None = None
    quote_number: Text50 | None = None
    validity_days: Days | None = None
    terms: Text5000 | None = None


class LineIn(BaseModel):
    category: Text100 = ""
    label: Label
    quantity: Quantity = 1
    unit_price: Money = 0
    cadence: Cadence = "once"
    included: bool = True
    note: Text2000 = ""


class LineUpdateIn(BaseModel):
    category: Text100 | None = None
    label: Label | None = None
    quantity: Quantity | None = None
    unit_price: Money | None = None
    cadence: Cadence | None = None
    included: bool | None = None
    note: Text2000 | None = None


class LineOut(LineIn):
    id: int


class BudgetOut(BaseModel):
    setting: SettingFields
    rates: dict[int, float]  # WBS column -> hourly rate, in place of the default
    lines: list[LineOut]


class RateIn(BaseModel):
    rate: Money | None


class CreatedOut(BaseModel):
    id: int


class CompanyIO(BaseModel):
    name: Text200 = ""
    address: Text1000 = ""
    legal: Text1000 = ""
    logo: Annotated[str, Field(max_length=360_000)] | None = None  # data URL


def budget_out(b: Budget) -> BudgetOut:
    return BudgetOut(
        setting=SettingFields.model_validate(b.setting),
        rates=b.rates,
        lines=[
            LineOut(
                id=l.id,
                category=l.category,
                label=l.label,
                quantity=l.quantity,
                unit_price=l.unit_price,
                cadence=l.cadence,  # type: ignore[arg-type]
                included=l.included,
                note=l.note,
            )
            for l in b.lines  # noqa: E741
        ],
    )


@router.get("/{project_id}/budget")
async def get_budget(project_id: int, principal: Member, rt: RuntimeDep) -> BudgetOut:
    return budget_out(await rt.budget.get(actor(principal), project_id))


@router.patch("/{project_id}/budget", status_code=204)
async def update_setting(
    project_id: int, body: SettingIn, principal: Member, rt: RuntimeDep
) -> None:
    changes = {
        k: v
        for k, v in body.model_dump(exclude_unset=True).items()
        if v is not None or k == "ceiling"
    }
    await rt.budget.update_setting(actor(principal), project_id, changes)


@router.put("/{project_id}/budget/rates/{person_id}", status_code=204)
async def set_rate(
    project_id: int, person_id: int, body: RateIn, principal: Member, rt: RuntimeDep
) -> None:
    await rt.budget.set_rate(actor(principal), project_id, person_id, body.rate)


@router.post("/{project_id}/budget/lines", status_code=201)
async def add_line(project_id: int, body: LineIn, principal: Member, rt: RuntimeDep) -> CreatedOut:
    return CreatedOut(id=await rt.budget.add_line(actor(principal), project_id, body.model_dump()))


@router.patch("/{project_id}/budget/lines/{line_id}", status_code=204)
async def update_line(
    project_id: int, line_id: int, body: LineUpdateIn, principal: Member, rt: RuntimeDep
) -> None:
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    await rt.budget.update_line(actor(principal), project_id, line_id, changes)


@router.delete("/{project_id}/budget/lines/{line_id}", status_code=204)
async def delete_line(project_id: int, line_id: int, principal: Member, rt: RuntimeDep) -> None:
    await rt.budget.delete_line(actor(principal), project_id, line_id)


@company_router.get("")
async def get_company(_: Member, rt: RuntimeDep) -> CompanyIO:
    c = await rt.budget.company()
    return CompanyIO(name=c.name, address=c.address, legal=c.legal, logo=c.logo)


@company_router.put("", status_code=204)
async def set_company(body: CompanyIO, _: Admin, rt: RuntimeDep) -> None:
    await rt.budget.set_company(**body.model_dump())
