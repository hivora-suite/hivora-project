"use client";

import { ArrowDown, ArrowUp, ListTree, MoreHorizontal, Pencil, Plus, Trash2, UserRound, UserRoundPen } from "lucide-react";
import type { ReactNode } from "react";

import { useAsk } from "@/components/ask";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { PlanItem, PlanPerson, Project } from "@/lib/api/client";
import { planApi, useMembers, usePlan, useProjectMutation } from "@/lib/api/hooks";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

import { phaseColor, stepHours, sum, tree, type Phase } from "./model";

/** An editable cell: saved when it loses the focus or on Enter, given back with Escape. */
export function Cell({
  value,
  onSave,
  label,
  number,
  disabled,
  className,
  placeholder,
}: {
  value: string | number;
  onSave: (value: string) => void;
  label: string;
  number?: boolean;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}) {
  const shown = number && value === 0 ? "" : String(value);
  return (
    <input
      key={shown} // a new value from the server replaces what is shown
      defaultValue={shown}
      aria-label={label}
      placeholder={placeholder}
      disabled={disabled}
      type={number ? "number" : "text"}
      inputMode={number ? "decimal" : undefined}
      min={number ? 0 : undefined}
      step={number ? "any" : undefined}
      onBlur={(e) => {
        const next = e.currentTarget.value.trim();
        if (next === shown) return;
        if (!number && !next && !placeholder) return void (e.currentTarget.value = shown); // a title is never empty
        onSave(next);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.currentTarget.value = shown;
          e.currentTarget.blur();
        }
      }}
      className={cn(
        "h-7 w-full min-w-0 rounded-md bg-transparent px-2 outline-none transition-colors placeholder:text-muted-foreground/60 enabled:hover:bg-muted/70 focus:bg-card focus:ring-2 focus:ring-ring disabled:cursor-default",
        number && "text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none",
        className,
      )}
    />
  );
}

function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={label} title={label} className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-60 transition-opacity hover:bg-muted hover:text-foreground hover:opacity-100 group-hover:opacity-100 focus-visible:opacity-100">
          <MoreHorizontal className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A project's WBS: phases and their steps, how often each is done, each person's hours,
 *  the assumptions, and totals in hours and days. Its steps are the Gantt's (D41). */
export function Wbs({ project }: { project: Project }) {
  const { t, lang, errorMessage } = useI18n();
  const ask = useAsk();
  const { data: plan, error } = usePlan(project.id);
  const { data: members = [] } = useMembers(project.id);
  const id = project.id;
  const addItem = useProjectMutation(planApi.addItem);
  const update = useProjectMutation(planApi.updateItem);
  const remove = useProjectMutation(planApi.deleteItem);
  const setHours = useProjectMutation(planApi.setHours);
  const addPerson = useProjectMutation(planApi.addPerson);
  const renamePerson = useProjectMutation(planApi.renamePerson);
  const deletePerson = useProjectMutation(planApi.deletePerson);
  const setHoursPerDay = useProjectMutation(planApi.setHoursPerDay);
  const canEdit = project.role !== "viewer" && !project.archived;
  const failure = error ?? [addItem, update, remove, setHours, addPerson, renamePerson, deletePerson, setHoursPerDay].find((m) => m.error)?.error;
  const n = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  if (!plan) return failure ? <Alert tone="danger">{errorMessage(failure)}</Alert> : null;

  const people = plan.people;
  const phases = tree(plan).filter((r): r is Phase => r.item.kind === "phase");
  const steps = plan.items.filter((i) => i.kind === "step");
  const perDay = plan.hours_per_day;
  const days = (hours: number) => n.format(hours / perDay);
  const free = members.filter((m) => !people.some((p) => p.user_id === m.user_id));
  const columns = 7 + people.length;

  const newPhase = async () => {
    const title = await ask({ title: t("wbs.newPhase"), action: t("wbs.add"), field: { label: t("wbs.title"), max: 200 } });
    if (title) addItem.mutate({ id, kind: "phase", title });
  };
  const newStep = async (phase: Phase) => {
    const title = await ask({ title: t("wbs.newStep"), description: t("wbs.inPhase", { number: phase.number, phase: phase.item.title }), action: t("wbs.add"), field: { label: t("wbs.title"), max: 200 } });
    if (title) addItem.mutate({ id, kind: "step", title, parent_id: phase.item.id });
  };
  const drop = async (item: PlanItem) => {
    const message = item.kind === "phase" ? "wbs.deletePhase" : "wbs.deleteStep";
    if ((await ask({ title: t(message, { name: item.title }), action: t("common.delete"), danger: true })) !== null) remove.mutate({ id, itemId: item.id });
  };
  const freePerson = async () => {
    const name = await ask({ title: t("wbs.freePerson"), action: t("wbs.add"), field: { label: t("wbs.personName"), max: 100 } });
    if (name) addPerson.mutate({ id, name });
  };
  const rename = async (person: PlanPerson) => {
    const name = await ask({ title: t("wbs.renamePerson"), action: t("common.save"), field: { label: t("wbs.personName"), value: person.name, max: 100 } });
    if (name) renamePerson.mutate({ id, personId: person.id, name });
  };
  const dropPerson = async (person: PlanPerson) => {
    if ((await ask({ title: t("wbs.removePerson", { name: person.name }), action: t("common.delete"), danger: true })) !== null) deletePerson.mutate({ id, personId: person.id });
  };
  const moves = (item: PlanItem, index: number, count: number) => (
    <>
      <DropdownMenuItem disabled={index === 0} onSelect={() => update.mutate({ id, itemId: item.id, position: index - 1 })}>
        <ArrowUp /> {t("wbs.moveUp")}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={index === count - 1} onSelect={() => update.mutate({ id, itemId: item.id, position: index + 1 })}>
        <ArrowDown /> {t("wbs.moveDown")}
      </DropdownMenuItem>
    </>
  );

  const th = "whitespace-nowrap px-2.5 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wide";
  const total = "px-3 text-right font-semibold tabular-nums";

  return (
    <div className="mb-8 grid gap-8">
      {failure && <Alert tone="danger">{errorMessage(failure)}</Alert>}
      <div className="grid gap-5">
        <p className="max-w-3xl text-pretty text-sm leading-relaxed text-muted-foreground">{t("wbs.intro")}</p>
        <div className="flex flex-wrap items-center justify-between gap-4">
          {canEdit && (
            <Button onClick={newPhase}>
              <Plus /> {t("wbs.newPhase")}
            </Button>
          )}
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            {t("wbs.hoursPerDay")}
            <span className="w-16 rounded-md border bg-card">
              <Cell number value={plan.hours_per_day} label={t("wbs.hoursPerDay")} disabled={!canEdit} onSave={(v) => Number(v) > 0 && setHoursPerDay.mutate({ id, hours_per_day: Number(v) })} />
            </span>
          </label>
        </div>
      </div>

      {phases.length === 0 ? (
        <Card className="grid place-items-center gap-4 px-10 py-16 text-center">
          <ListTree className="size-10 text-muted-foreground" />
          <p className="max-w-md text-sm text-muted-foreground">{t("wbs.empty")}</p>
        </Card>
      ) : (
        <div className="surface overflow-x-auto rounded-xl border">
          <table className="w-full min-w-max border-collapse text-[13px]">
            <thead className="border-b bg-muted/60 text-muted-foreground">
              <tr>
                <th className={cn(th, "w-14 pl-4")}>{t("wbs.number")}</th>
                <th className={cn(th, "min-w-72")}>{t("wbs.step")}</th>
                <th className={cn(th, "w-24 text-right")} title={t("wbs.frequencyHelp")}>
                  {t("wbs.frequency")}
                </th>
                {people.map((p) => (
                  <th key={p.id} className={cn(th, "w-28 normal-case tracking-normal")}>
                    <div className="flex items-center justify-end gap-1">
                      {p.user_id ? <UserRound aria-hidden className="size-3.5 shrink-0 text-primary" /> : <UserRoundPen aria-hidden className="size-3.5 shrink-0" />}
                      <span className="truncate text-[13px] text-foreground" title={p.user_id ? t("wbs.member") : t("wbs.freeOne")}>
                        {p.name}
                      </span>
                      {canEdit && (
                        <RowMenu label={t("wbs.personActions", { name: p.name })}>
                          {!p.user_id && (
                            <DropdownMenuItem onSelect={() => rename(p)}>
                              <Pencil /> {t("wbs.renamePerson")}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem className="text-danger" onSelect={() => dropPerson(p)}>
                            <Trash2 /> {t("wbs.removePersonShort")}
                          </DropdownMenuItem>
                        </RowMenu>
                      )}
                    </div>
                  </th>
                ))}
                <th className={cn(th, "w-12")}>
                  {canEdit && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="icon" className="size-7" aria-label={t("wbs.addPerson")} title={t("wbs.addPerson")}>
                          <Plus />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <div className="px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t("wbs.projectMembers")}</div>
                        {free.map((m) => (
                          <DropdownMenuItem key={m.user_id} onSelect={() => addPerson.mutate({ id, user_id: m.user_id })}>
                            <UserRound /> {m.username}
                          </DropdownMenuItem>
                        ))}
                        {free.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("wbs.allMembers")}</p>}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={freePerson}>
                          <UserRoundPen /> {t("wbs.freePerson")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </th>
                <th className={cn(th, "w-28 text-right")}>{t("wbs.total")}</th>
                <th className={cn(th, "min-w-64")}>{t("wbs.hypotheses")}</th>
                <th className="w-10" />
              </tr>
            </thead>
            {phases.map((phase, pi) => {
              const kids = phase.children.filter((c) => c.item.kind === "step");
              const color = phaseColor(phase.index);
              return (
                <tbody key={phase.item.id} className="border-b last:border-b-0">
                  <tr className="group" style={{ background: `color-mix(in oklch, ${color} 14%, var(--card))` }}>
                    <td className="py-1.5 pl-4 pr-2 font-mono text-[13px] font-semibold" style={{ boxShadow: `inset 4px 0 0 ${color}` }}>
                      {phase.number}
                    </td>
                    <td className="py-1.5">
                      <Cell value={phase.item.title} label={t("wbs.title")} disabled={!canEdit} className="font-semibold" onSave={(title) => update.mutate({ id, itemId: phase.item.id, title })} />
                    </td>
                    <td />
                    {people.map((p) => (
                      <td key={p.id} className="px-3 text-right font-medium tabular-nums">
                        {sum(kids.map((k) => k.item), p.id) ? n.format(sum(kids.map((k) => k.item), p.id)) : ""}
                      </td>
                    ))}
                    <td />
                    <td className={total}>{n.format(sum(kids.map((k) => k.item)))}</td>
                    <td className="px-3 text-xs text-muted-foreground">{t("wbs.phaseDays", { days: days(sum(kids.map((k) => k.item))) })}</td>
                    <td className="pr-2">
                      {canEdit && (
                        <RowMenu label={t("wbs.rowActions", { name: phase.item.title })}>
                          <DropdownMenuItem onSelect={() => newStep(phase)}>
                            <Plus /> {t("wbs.addStep")}
                          </DropdownMenuItem>
                          {moves(phase.item, pi, phases.length)}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-danger" onSelect={() => drop(phase.item)}>
                            <Trash2 /> {t("common.delete")}
                          </DropdownMenuItem>
                        </RowMenu>
                      )}
                    </td>
                  </tr>
                  {kids.map(({ item, number }, si) => (
                    <tr key={item.id} className="group border-t border-border/60 transition-colors hover:bg-muted/30">
                      <td className="py-1 pl-4 pr-2 font-mono text-[11px] text-muted-foreground" style={{ boxShadow: `inset 4px 0 0 color-mix(in oklch, ${color} 45%, transparent)` }}>
                        {number}
                      </td>
                      <td className="py-1 pl-3">
                        <Cell value={item.title} label={t("wbs.title")} disabled={!canEdit} onSave={(title) => update.mutate({ id, itemId: item.id, title })} />
                      </td>
                      <td>
                        <Cell number value={item.frequency} label={t("wbs.frequencyOf", { name: item.title })} disabled={!canEdit} onSave={(v) => update.mutate({ id, itemId: item.id, frequency: Number(v) || 0 })} />
                      </td>
                      {people.map((p) => (
                        <td key={p.id}>
                          <Cell
                            number
                            value={item.hours[p.id] ?? 0}
                            label={t("wbs.hoursOf", { name: p.name, step: item.title })}
                            placeholder="·"
                            disabled={!canEdit}
                            onSave={(v) => setHours.mutate({ id, itemId: item.id, personId: p.id, hours: Number(v) || 0 })}
                          />
                        </td>
                      ))}
                      <td />
                      <td className="px-3 text-right tabular-nums">{n.format(stepHours(item))}</td>
                      <td>
                        <Cell value={item.hypotheses} label={t("wbs.hypothesesOf", { name: item.title })} placeholder={canEdit ? t("wbs.hypothesesHint") : ""} disabled={!canEdit} className="text-muted-foreground focus:text-foreground" onSave={(hypotheses) => update.mutate({ id, itemId: item.id, hypotheses })} />
                      </td>
                      <td className="pr-2">
                        {canEdit && (
                          <RowMenu label={t("wbs.rowActions", { name: item.title })}>
                            {moves(item, si, kids.length)}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-danger" onSelect={() => drop(item)}>
                              <Trash2 /> {t("common.delete")}
                            </DropdownMenuItem>
                          </RowMenu>
                        )}
                      </td>
                    </tr>
                  ))}
                  {canEdit && (
                    <tr>
                      <td />
                      <td colSpan={columns - 1} className="pb-3 pl-4 pt-1">
                        <button type="button" onClick={() => newStep(phase)} className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                          <Plus className="size-3.5" /> {t("wbs.addStepIn", { phase: phase.number })}
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              );
            })}
            <tfoot className="border-t-2">
              <tr className="bg-muted/50">
                <td />
                <td className="py-2.5 pl-5 text-[10px] font-semibold uppercase tracking-wide">{t("wbs.totalHours")}</td>
                <td />
                {people.map((p) => (
                  <td key={p.id} className={total}>
                    {n.format(sum(steps, p.id))}
                  </td>
                ))}
                <td />
                <td className={cn(total, "text-base text-primary")}>{n.format(sum(steps))}</td>
                <td colSpan={2} />
              </tr>
              <tr className="bg-muted/30">
                <td />
                <td className="py-2.5 pl-5 text-[10px] font-semibold uppercase tracking-wide">{t("wbs.totalDays")}</td>
                <td />
                {people.map((p) => (
                  <td key={p.id} className={total}>
                    {days(sum(steps, p.id))}
                  </td>
                ))}
                <td />
                <td className={cn(total, "text-base text-primary")}>{days(sum(steps))}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {phases.length > 0 && people.length > 0 && (
        <section aria-labelledby="wbs-summary" className="grid gap-4">
          <h2 id="wbs-summary" className="text-lg font-semibold">
            {t("wbs.summary")}
          </h2>
          <p className="-mt-1 max-w-3xl text-pretty text-sm leading-relaxed text-muted-foreground">{t("wbs.summaryHelp")}</p>
          <div className="surface overflow-x-auto rounded-xl border">
            <table className="w-full min-w-max border-collapse text-[13px]">
              <thead className="border-b bg-muted/60 text-muted-foreground">
                <tr>
                  <th className={cn(th, "pl-4")}>{t("wbs.phase")}</th>
                  {people.map((p) => (
                    <th key={p.id} className={cn(th, "text-right normal-case tracking-normal text-foreground")}>
                      {p.name}
                    </th>
                  ))}
                  <th className={cn(th, "text-right")}>{t("wbs.maxLoad")}</th>
                  <th className={cn(th, "pr-4 text-right")}>{t("wbs.minDuration")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {phases.map((phase) => {
                  const kids = phase.children.map((c) => c.item);
                  const max = Math.max(0, ...people.map((p) => sum(kids, p.id)));
                  return (
                    <tr key={phase.item.id} className="hover:bg-muted/30">
                      <td className="py-2 pl-4 pr-3" style={{ boxShadow: `inset 4px 0 0 ${phaseColor(phase.index)}` }}>
                        <span className="mr-2 font-mono text-xs text-muted-foreground">{phase.number}</span>
                        {phase.item.title}
                      </td>
                      {people.map((p) => (
                        <td key={p.id} className="px-3 text-right tabular-nums">
                          {n.format(sum(kids, p.id))}
                        </td>
                      ))}
                      <td className="px-3 text-right font-medium tabular-nums">{n.format(max)} h</td>
                      <td className="pr-4 text-right font-semibold tabular-nums">{t("wbs.daysValue", { days: days(max) })}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 bg-muted/50">
                <tr>
                  <td className="py-2.5 pl-4 text-[10px] font-semibold uppercase tracking-wide">{t("wbs.sum")}</td>
                  {people.map((p) => (
                    <td key={p.id} className={total}>
                      {n.format(sum(steps, p.id))}
                    </td>
                  ))}
                  <td className={total}>{n.format(phases.reduce((a, ph) => a + Math.max(0, ...people.map((p) => sum(ph.children.map((c) => c.item), p.id))), 0))} h</td>
                  <td className={cn(total, "pr-4 text-primary")}>
                    {t("wbs.daysValue", { days: days(phases.reduce((a, ph) => a + Math.max(0, ...people.map((p) => sum(ph.children.map((c) => c.item), p.id))), 0)) })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
