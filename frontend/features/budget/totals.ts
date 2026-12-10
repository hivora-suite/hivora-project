import { sum, tree } from "@/features/plan/model";
import type { Budget, BudgetLine, Plan } from "@/lib/api/client";
import { useI18n } from "@/lib/i18n";

const cost = (l: BudgetLine) => l.quantity * l.unit_price;
const add = (lines: BudgetLine[]) => lines.reduce((n, l) => n + cost(l), 0);

/** Every figure of the budget (D45): WBS hours × rates, the lines that are included,
 *  contingency on the labour. The one-off total is the quote's; recurring costs stand beside it. */
export function totals(plan: Plan, budget: Budget) {
  const { setting, rates } = budget;
  const steps = plan.items;
  const rate = (personId: number) => rates[personId] ?? setting.default_rate;
  const people = plan.people.map((p) => {
    const hours = sum(steps, p.id);
    return { person: p, hours, rate: rate(p.id), cost: hours * rate(p.id) };
  });
  const phases = tree(plan).flatMap((root) => {
    if (root.item.kind !== "phase") return [];
    const kids = root.children.map((c) => c.item);
    return [{ item: root.item, number: root.number, hours: sum(kids), cost: plan.people.reduce((n, p) => n + sum(kids, p.id) * rate(p.id), 0) }];
  });
  const kept = budget.lines.filter((l) => l.included);
  const hours = sum(steps);
  const labour = people.reduce((n, p) => n + p.cost, 0);
  const contingency = (labour * setting.contingency) / 100;
  const once = add(kept.filter((l) => l.cadence === "once"));
  const month = add(kept.filter((l) => l.cadence === "month"));
  const year = add(kept.filter((l) => l.cadence === "year"));
  const oneOff = labour + contingency + once; // HT
  const recurring = month * 12 + year; // HT, per year
  const firstYear = oneOff + recurring;
  const vat = setting.vat / 100;
  return {
    people,
    phases,
    hours,
    days: hours / plan.hours_per_day,
    labour,
    contingency,
    once,
    month,
    year,
    recurring,
    oneOff,
    oneOffVat: oneOff * vat,
    oneOffTtc: oneOff * (1 + vat),
    firstYear,
    firstYearTtc: firstYear * (1 + vat),
    ceiling: setting.ceiling,
    gap: setting.ceiling === null ? null : setting.ceiling - firstYear, // > 0: under the ceiling
    cost,
  };
}
export type Totals = ReturnType<typeof totals>;

/** Formats amounts in the budget's currency, and plain numbers. */
export function useMoney(currency: string) {
  const { lang } = useI18n();
  const money = new Intl.NumberFormat(lang, { style: "currency", currency, maximumFractionDigits: 2 });
  const n = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  return { money: (v: number) => money.format(v), n: (v: number) => n.format(v) };
}
