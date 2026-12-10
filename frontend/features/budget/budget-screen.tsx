"use client";

import { Calculator, ChevronDown, FileText, Package, PieChart, Plus, SlidersHorizontal, Trash2, UsersRound } from "lucide-react";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapse } from "@/components/ui/collapse";
import { Select, Switch, Textarea } from "@/components/ui/input";
import { SideNav } from "@/features/export/export-screen";
import { Cell } from "@/features/plan/wbs";
import type { Budget, BudgetLine, BudgetSetting, Plan, Project } from "@/lib/api/client";
import { budgetApi, useBudget, usePlan, useProjectMutation } from "@/lib/api/hooks";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

import { Quote } from "./quote";
import { totals, useMoney, type Totals } from "./totals";

type View = "summary" | "labour" | "lines" | "quote";
const VIEWS: { key: View; label: MessageKey; icon: typeof Package }[] = [
  { key: "summary", label: "budget.summary", icon: PieChart },
  { key: "labour", label: "budget.labour", icon: UsersRound },
  { key: "lines", label: "budget.lines", icon: Package },
  { key: "quote", label: "budget.quote", icon: FileText },
];
const CURRENCIES = ["EUR", "CHF", "USD", "GBP", "CAD"];
const CADENCES = ["once", "month", "year"] as const;

type Ctx = { project: Project; plan: Plan; budget: Budget; sums: Totals };

/** The Budget tab (D45), managers only: summary, labour from the WBS, priced lines, quote. */
export function BudgetScreen({ project }: { project: Project }) {
  const { t, errorMessage } = useI18n();
  const [view, setView] = useState<View>("summary");
  const plan = usePlan(project.id);
  const budget = useBudget(project.id);
  const error = plan.error ?? budget.error;
  if (error) return <Alert tone="danger">{errorMessage(error)}</Alert>;
  if (!plan.data || !budget.data) return null;
  const ctx: Ctx = { project, plan: plan.data, budget: budget.data, sums: totals(plan.data, budget.data) };
  return (
    <div className="mb-8 grid gap-5 md:grid-cols-[13rem_minmax(0,1fr)]">
      <SideNav label={t("budget.views")} items={VIEWS} value={view} onChange={setView} />
      <div className="grid min-w-0 content-start gap-5">
        <Settings project={project} setting={budget.data.setting} />
        {view === "summary" && <Summary {...ctx} />}
        {view === "labour" && <Labour {...ctx} />}
        {view === "lines" && <Lines {...ctx} />}
        {view === "quote" && <Quote {...ctx} />}
      </div>
    </div>
  );
}

function useEdit(project: Project) {
  const update = useProjectMutation(budgetApi.update);
  return { update, save: (b: Partial<BudgetSetting>) => update.mutate({ id: project.id, ...b }) };
}

/** A labelled box around an editable cell. */
function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={cn("grid gap-1 text-xs font-medium text-muted-foreground", wide && "sm:col-span-2")}>
      {label}
      <span className="rounded-md border bg-card text-sm text-foreground">{children}</span>
    </label>
  );
}

function Settings({ project, setting }: { project: Project; setting: BudgetSetting }) {
  const { t, errorMessage } = useI18n();
  const [open, setOpen] = useState(false);
  const { update, save } = useEdit(project);
  const num = (key: keyof BudgetSetting, label: MessageKey) => (
    <Field label={t(label)}>
      <Cell number value={(setting[key] as number | null) ?? 0} label={t(label)} onSave={(v) => save({ [key]: v === "" && key === "ceiling" ? null : Number(v) || 0 })} />
    </Field>
  );
  const text = (key: "client" | "terms", label: MessageKey) => (
    <Field label={t(label)} wide>
      <Textarea key={setting[key]} defaultValue={setting[key]} aria-label={t(label)} rows={3} className="border-0 bg-transparent" onBlur={(e) => e.currentTarget.value.trim() !== setting[key] && save({ [key]: e.currentTarget.value })} />
    </Field>
  );
  return (
    <Card data-no-export className="px-4 py-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-sm font-medium">
        <SlidersHorizontal className="size-4" /> {t("budget.settings")}
        <ChevronDown className={cn("ml-auto size-4 transition-transform", open && "rotate-180")} />
      </button>
      <Collapse open={open}>
        <div className="grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          {num("default_rate", "budget.defaultRate")}
          {num("vat", "budget.vat")}
          {num("contingency", "budget.contingency")}
          {num("ceiling", "budget.ceiling")}
          <Field label={t("budget.currency")}>
            <Select value={setting.currency} onChange={(e) => save({ currency: e.target.value })} className="h-7 border-0 bg-transparent">
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label={t("budget.quoteNumber")}>
            <Cell value={setting.quote_number} placeholder="2026-001" label={t("budget.quoteNumber")} onSave={(v) => save({ quote_number: v })} />
          </Field>
          {num("validity_days", "budget.validity")}
          <span />
          {text("client", "budget.client")}
          {text("terms", "budget.terms")}
        </div>
        {update.error && <Alert tone="danger" className="mt-3">{errorMessage(update.error)}</Alert>}
      </Collapse>
    </Card>
  );
}

function Tile({ label, value, sub, strong }: { label: string; value: string; sub?: string; strong?: boolean }) {
  return (
    <Card className={cn("grid content-start gap-1 px-4 py-3", strong && "border-primary bg-primary/10")}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className={cn("text-xl font-semibold tabular-nums", strong && "text-primary")}>{value}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </Card>
  );
}

function Summary({ budget, sums: s }: Ctx) {
  const { t } = useI18n();
  const { money, n } = useMoney(budget.setting.currency);
  const used = s.ceiling ? Math.min(100, (s.firstYear / s.ceiling) * 100) : 0;
  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label={t("budget.hours")} value={`${n(s.hours)} h`} sub={t("budget.daysOf", { days: n(s.days) })} />
        <Tile label={t("budget.labour")} value={money(s.labour)} sub={s.contingency ? t("budget.plusContingency", { amount: money(s.contingency) }) : undefined} />
        <Tile label={t("budget.once")} value={money(s.once)} />
        <Tile label={t("budget.recurring")} value={`${money(s.recurring)} ${t("budget.perYear")}`} sub={s.month ? `${money(s.month)} ${t("budget.perMonth")}` : undefined} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label={t("budget.totalHt")} value={money(s.oneOff)} sub={`${t("budget.vatAmount", { rate: n(budget.setting.vat) })} ${money(s.oneOffVat)}`} />
        <Tile strong label={t("budget.totalTtc")} value={money(s.oneOffTtc)} />
        <Tile label={t("budget.firstYear")} value={money(s.firstYear)} sub={`${money(s.firstYearTtc)} ${t("budget.ttc")}`} />
      </div>
      {s.ceiling !== null && s.gap !== null && (
        <Card className="grid gap-2 px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-medium">{t("budget.ceilingUse", { ceiling: money(s.ceiling) })}</span>
            <span className={cn("font-semibold tabular-nums", s.gap < 0 ? "text-danger" : "text-ok")}>
              {t(s.gap < 0 ? "budget.over" : "budget.under", { amount: money(Math.abs(s.gap)) })}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-valuenow={Math.round(used)} aria-valuemin={0} aria-valuemax={100} aria-label={t("budget.ceiling")}>
            <div className={cn("h-full rounded-full", s.gap < 0 ? "bg-danger" : "bg-primary")} style={{ width: `${used}%` }} />
          </div>
        </Card>
      )}
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 text-left">{t("budget.phase")}</th>
              <th className="px-4 py-2 text-right">{t("budget.hours")}</th>
              <th className="px-4 py-2 text-right">{t("budget.cost")}</th>
              <th className="w-1/3 px-4 py-2 text-left">{t("budget.share")}</th>
            </tr>
          </thead>
          <tbody>
            {s.phases.map((p) => (
              <tr key={p.item.id} className="border-t">
                <td className="px-4 py-2">
                  {p.number}. {p.item.title}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{n(p.hours)} h</td>
                <td className="px-4 py-2 text-right tabular-nums">{money(p.cost)}</td>
                <td className="px-4 py-2">
                  <div className="h-1.5 rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${s.labour ? (p.cost / s.labour) * 100 : 0}%` }} />
                  </div>
                </td>
              </tr>
            ))}
            {!s.phases.length && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                  {t("budget.noWbs")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

const TH = "px-3 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wide";
const NUM = "whitespace-nowrap px-3 text-right tabular-nums";

function Labour({ project, budget, sums: s }: Ctx) {
  const { t, errorMessage } = useI18n();
  const { money, n } = useMoney(budget.setting.currency);
  const setRate = useProjectMutation(budgetApi.setRate);
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">{t("budget.labourIntro", { rate: money(budget.setting.default_rate) })}</p>
      {setRate.error && <Alert tone="danger">{errorMessage(setRate.error)}</Alert>}
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-muted-foreground">
            <tr>
              <th className={TH}>{t("budget.column")}</th>
              <th className={cn(TH, "text-right")}>{t("budget.hours")}</th>
              <th className={cn(TH, "w-36 text-right")}>{t("budget.rate")}</th>
              <th className={cn(TH, "text-right")}>{t("budget.cost")}</th>
            </tr>
          </thead>
          <tbody>
            {s.people.map(({ person, hours, cost }) => (
              <tr key={person.id} className="border-t">
                <td className="px-3 py-1.5 font-medium">{person.name}</td>
                <td className={NUM}>{n(hours)} h</td>
                <td className="px-1">
                  <Cell
                    number
                    value={budget.rates[person.id] ?? 0}
                    placeholder={n(budget.setting.default_rate)}
                    label={t("budget.rateOf", { name: person.name })}
                    onSave={(v) => setRate.mutate({ id: project.id, personId: person.id, rate: v === "" ? null : Number(v) || 0 })}
                  />
                </td>
                <td className={NUM}>{money(cost)}</td>
              </tr>
            ))}
            {!s.people.length && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                  {t("budget.noWbs")}
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="border-t-2 font-semibold">
            <tr>
              <td className="px-3 py-2.5">{t("budget.total")}</td>
              <td className={NUM}>{n(s.hours)} h</td>
              <td />
              <td className={cn(NUM, "text-primary")}>{money(s.labour)}</td>
            </tr>
            {s.contingency > 0 && (
              <tr className="text-muted-foreground">
                <td className="px-3 py-1.5">{t("budget.contingencyLine", { rate: n(budget.setting.contingency) })}</td>
                <td colSpan={2} />
                <td className={NUM}>{money(s.contingency)}</td>
              </tr>
            )}
          </tfoot>
        </table>
      </Card>
    </div>
  );
}

function Lines({ project, budget, sums: s }: Ctx) {
  const { t, errorMessage } = useI18n();
  const { money } = useMoney(budget.setting.currency);
  const add = useProjectMutation(budgetApi.addLine);
  const update = useProjectMutation(budgetApi.updateLine);
  const remove = useProjectMutation(budgetApi.deleteLine);
  const error = add.error ?? update.error ?? remove.error;
  const id = project.id;
  const categories = [...new Set(budget.lines.map((l) => l.category))];
  const edit = (l: BudgetLine, b: Partial<BudgetLine>) => update.mutate({ id, lineId: l.id, ...b });
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto max-w-2xl text-sm text-muted-foreground">{t("budget.linesIntro")}</p>
        <Button onClick={() => add.mutate({ id, label: t("budget.newLine"), category: categories.at(-1) ?? "" })}>
          <Plus /> {t("budget.addLine")}
        </Button>
      </div>
      {error && <Alert tone="danger">{errorMessage(error)}</Alert>}
      {!budget.lines.length ? (
        <Card className="grid place-items-center gap-3 px-10 py-14 text-center">
          <Calculator className="size-9 text-muted-foreground" />
          <p className="max-w-md text-sm text-muted-foreground">{t("budget.noLines")}</p>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th className={cn(TH, "w-14")}>{t("budget.included")}</th>
                <th className={cn(TH, "w-36")}>{t("budget.category")}</th>
                <th className={cn(TH, "min-w-48")}>{t("budget.label")}</th>
                <th className={cn(TH, "w-20 text-right")}>{t("budget.quantity")}</th>
                <th className={cn(TH, "w-28 text-right")}>{t("budget.unitPrice")}</th>
                <th className={cn(TH, "w-36")}>{t("budget.cadence")}</th>
                <th className={cn(TH, "w-28 text-right")}>{t("budget.cost")}</th>
                <th className={cn(TH, "min-w-32")}>{t("budget.note")}</th>
                <th className="w-10" />
              </tr>
            </thead>
            {categories.map((c) => {
              const lines = budget.lines.filter((l) => l.category === c);
              return (
                <tbody key={c}>
                  <tr className="border-t bg-muted/30">
                    <td colSpan={6} className="px-3 py-1.5 text-xs font-semibold">
                      {c || t("budget.noCategory")}
                    </td>
                    <td className={cn(NUM, "text-xs font-semibold")}>
                      {CADENCES.map((k) => [k, lines.filter((l) => l.included && l.cadence === k).reduce((a, l) => a + s.cost(l), 0)] as const)
                        .filter(([, v]) => v)
                        .map(([k, v]) => `${money(v)}${k === "once" ? "" : ` ${t(k === "month" ? "budget.perMonth" : "budget.perYear")}`}`)
                        .join(" + ") || money(0)}
                    </td>
                    <td colSpan={2} />
                  </tr>
                  {lines.map((l) => (
                    <tr key={l.id} className={cn("border-t", !l.included && "text-muted-foreground line-through decoration-muted-foreground/50")}>
                      <td className="px-3">
                        <Switch checked={l.included} aria-label={t("budget.includedOf", { name: l.label })} onChange={(e) => edit(l, { included: e.target.checked })} />
                      </td>
                      <td className="px-1">
                        <Cell value={l.category} placeholder={t("budget.noCategory")} label={t("budget.category")} onSave={(v) => edit(l, { category: v })} />
                      </td>
                      <td className="px-1">
                        <Cell value={l.label} label={t("budget.label")} onSave={(v) => edit(l, { label: v })} />
                      </td>
                      <td className="px-1">
                        <Cell number value={l.quantity} label={t("budget.quantity")} onSave={(v) => edit(l, { quantity: Number(v) || 0 })} />
                      </td>
                      <td className="px-1">
                        <Cell number value={l.unit_price} label={t("budget.unitPrice")} onSave={(v) => edit(l, { unit_price: Number(v) || 0 })} />
                      </td>
                      <td className="px-1">
                        <Select value={l.cadence} aria-label={t("budget.cadence")} onChange={(e) => edit(l, { cadence: e.target.value as BudgetLine["cadence"] })} className="h-7 border-0 bg-transparent text-[13px]">
                          {CADENCES.map((c) => (
                            <option key={c} value={c}>
                              {t(`budget.cadence.${c}`)}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className={NUM}>{money(s.cost(l))}</td>
                      <td className="px-1">
                        <Cell value={l.note} placeholder="—" label={t("budget.note")} onSave={(v) => edit(l, { note: v })} />
                      </td>
                      <td className="px-1">
                        <Button variant="ghost" size="icon" aria-label={t("budget.deleteLine", { name: l.label })} onClick={() => remove.mutate({ id, lineId: l.id })}>
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
            <tfoot className="border-t-2 text-sm font-semibold">
              <tr>
                <td colSpan={6} className="px-3 py-2">{t("budget.once")}</td>
                <td className={NUM}>{money(s.once)}</td>
                <td colSpan={2} />
              </tr>
              {(s.month > 0 || s.year > 0) && (
                <tr>
                  <td colSpan={6} className="px-3 py-2">{t("budget.recurring")}</td>
                  <td className={NUM}>{money(s.recurring)} {t("budget.perYear")}</td>
                  <td colSpan={2} className="px-3 text-xs font-normal text-muted-foreground">
                    {s.month > 0 && `${money(s.month)} ${t("budget.perMonth")}`}
                  </td>
                </tr>
              )}
            </tfoot>
          </table>
        </Card>
      )}
    </div>
  );
}
