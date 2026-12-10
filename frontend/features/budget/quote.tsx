"use client";

import { FileSpreadsheet, FileText } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { printPdf, saveCsv } from "@/features/export/files";
import type { Budget, Plan, Project } from "@/lib/api/client";
import { useCompany } from "@/lib/api/hooks";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

import { useMoney, type Totals } from "./totals";

type Row = { label: string; quantity: number | null; unit: string; price: number | null; total: number };

/** The client quote (D45): the company's identity, the one-off work and items, then what
 *  recurs; printed in portrait or saved as CSV. Labour is detailed by phase or by WBS column. */
export function Quote({ project, plan, budget, sums: s }: { project: Project; plan: Plan; budget: Budget; sums: Totals }) {
  const { t, lang } = useI18n();
  const { data: company } = useCompany();
  const [detail, setDetail] = useState<"phase" | "person">("phase");
  const sheet = useRef<HTMLDivElement>(null);
  const { money, n } = useMoney(budget.setting.currency);
  const { setting } = budget;
  const today = new Date();
  const until = new Date(today.getTime() + setting.validity_days * 86_400_000);
  const date = (d: Date) => d.toLocaleDateString(lang);
  const h = t("budget.unitHour");

  const labour: Row[] =
    detail === "phase"
      ? s.phases.filter((p) => p.cost).map((p) => ({ label: p.item.title, quantity: p.hours, unit: h, price: null, total: p.cost }))
      : s.people.filter((p) => p.cost).map((p) => ({ label: p.person.name, quantity: p.hours, unit: h, price: p.rate, total: p.cost }));
  if (s.contingency) labour.push({ label: t("budget.contingencyLine", { rate: n(setting.contingency) }), quantity: null, unit: "", price: null, total: s.contingency });
  const kept = budget.lines.filter((l) => l.included);
  const line = (l: (typeof kept)[number]): Row => ({ label: l.category ? `${l.category} — ${l.label}` : l.label, quantity: l.quantity, unit: "", price: l.unit_price, total: s.cost(l) });
  const once = kept.filter((l) => l.cadence === "once").map(line);
  const monthly = kept.filter((l) => l.cadence === "month").map(line);
  const yearly = kept.filter((l) => l.cadence === "year").map(line);
  const title = `${t("budget.quote")} ${setting.quote_number || project.name}`;

  const csv = () => {
    const rows = (title: string, list: Row[]) => [[title], ...list.map((r) => [r.label, r.quantity === null ? "" : n(r.quantity), r.unit, r.price === null ? "" : n(r.price), n(r.total)])];
    saveCsv(`${title.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.csv`, [
      [t("budget.label"), t("budget.quantity"), t("budget.unit"), t("budget.unitPrice"), t("budget.totalHtShort")],
      ...rows(t("budget.labour"), labour),
      ...rows(t("budget.once"), once),
      [t("budget.totalHt"), "", "", "", n(s.oneOff)],
      [t("budget.vatAmount", { rate: n(setting.vat) }), "", "", "", n(s.oneOffVat)],
      [t("budget.totalTtc"), "", "", "", n(s.oneOffTtc)],
      ...(monthly.length ? rows(t("budget.monthly"), monthly) : []),
      ...(yearly.length ? rows(t("budget.yearly"), yearly) : []),
    ]);
  };

  const table = (heading: string, list: Row[]) =>
    list.length > 0 && (
      <>
        <tr>
          <td colSpan={5} className="pt-4 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {heading}
          </td>
        </tr>
        {list.map((r, i) => (
          <tr key={i} className="border-b">
            <td className="py-1.5 pr-2">{r.label}</td>
            <td className="py-1.5 text-right tabular-nums">{r.quantity === null ? "" : n(r.quantity)}</td>
            <td className="py-1.5 pl-1 text-muted-foreground">{r.unit}</td>
            <td className="py-1.5 text-right tabular-nums">{r.price === null ? "" : money(r.price)}</td>
            <td className="py-1.5 text-right tabular-nums">{money(r.total)}</td>
          </tr>
        ))}
      </>
    );
  const total = (label: string, value: number, strong?: boolean) => (
    <div className={cn("flex justify-between gap-6 py-1 tabular-nums", strong && "border-t pt-2 text-base font-semibold")}>
      <span>{label}</span>
      <span>{money(value)}</span>
    </div>
  );

  return (
    <div className="grid gap-3">
      <div data-no-export className="flex flex-wrap items-center gap-2">
        <label className="mr-auto flex items-center gap-2 text-sm text-muted-foreground">
          {t("budget.detail")}
          <Select value={detail} onChange={(e) => setDetail(e.target.value as "phase" | "person")} className="h-8 w-auto">
            <option value="phase">{t("budget.byPhase")}</option>
            <option value="person">{t("budget.byColumn")}</option>
          </Select>
        </label>
        <Button onClick={() => sheet.current && printPdf(title, sheet.current)}>
          <FileText /> {t("export.pdf")}
        </Button>
        <Button variant="outline" onClick={csv}>
          <FileSpreadsheet /> {t("export.csv")}
        </Button>
      </div>
      {!company?.name && <p data-no-export className="text-sm text-muted-foreground">{t("budget.noCompany")}</p>}
      <div data-export-pane className="overflow-auto rounded-xl border bg-muted/40 p-5">
        <div ref={sheet} data-export-sheet data-quote className="mx-auto grid w-full max-w-[718px] gap-6 bg-card p-8 text-[13px] shadow-sm">
          <header className="flex items-start justify-between gap-6">
            <div className="grid gap-1">
              {company?.logo && <img src={company.logo} alt="" className="mb-2 max-h-16 max-w-48 object-contain object-left" />}
              <strong className="text-base">{company?.name}</strong>
              <p className="whitespace-pre-line text-muted-foreground">{company?.address}</p>
            </div>
            <div className="grid gap-1 text-right">
              <h2 className="text-xl font-semibold">{t("budget.quote")}</h2>
              {setting.quote_number && <span>{t("budget.numberOf", { number: setting.quote_number })}</span>}
              <span className="text-muted-foreground">{t("budget.dated", { date: date(today) })}</span>
              {setting.validity_days > 0 && <span className="text-muted-foreground">{t("budget.validUntil", { date: date(until) })}</span>}
            </div>
          </header>
          <div className="flex flex-wrap justify-between gap-6">
            <div className="grid gap-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("budget.project")}</span>
              <strong>{project.name}</strong>
              <span className="text-muted-foreground">{t("budget.daysOf", { days: n(s.days) })} · {n(s.hours)} h</span>
            </div>
            {setting.client && (
              <div className="grid min-w-48 gap-1 rounded-md border p-3">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("budget.client")}</span>
                <p className="whitespace-pre-line">{setting.client}</p>
              </div>
            )}
          </div>
          <table className="w-full border-collapse">
            <thead className="border-b-2 text-xs text-muted-foreground">
              <tr>
                <th className="py-1.5 text-left font-semibold">{t("budget.label")}</th>
                <th className="w-16 py-1.5 text-right font-semibold">{t("budget.quantity")}</th>
                <th className="w-8" />
                <th className="w-24 py-1.5 text-right font-semibold">{t("budget.unitPrice")}</th>
                <th className="w-28 py-1.5 text-right font-semibold">{t("budget.totalHtShort")}</th>
              </tr>
            </thead>
            <tbody>
              {table(t("budget.labour"), labour)}
              {table(t("budget.once"), once)}
            </tbody>
          </table>
          <div className="ml-auto grid w-72">
            {total(t("budget.totalHt"), s.oneOff)}
            {total(t("budget.vatAmount", { rate: n(setting.vat) }), s.oneOffVat)}
            {total(t("budget.totalTtc"), s.oneOffTtc, true)}
          </div>
          {(monthly.length > 0 || yearly.length > 0) && (
            <div className="grid gap-2">
              <table className="w-full border-collapse">
                <tbody>
                  {table(t("budget.monthly"), monthly)}
                  {table(t("budget.yearly"), yearly)}
                </tbody>
              </table>
              <p className="text-right text-muted-foreground">
                {t("budget.recurringTotal", { amount: money(s.recurring) })}
              </p>
            </div>
          )}
          {setting.terms && <p className="whitespace-pre-line text-muted-foreground">{setting.terms}</p>}
          {company?.legal && <footer className="whitespace-pre-line border-t pt-3 text-center text-[11px] text-muted-foreground">{company.legal}</footer>}
        </div>
      </div>
    </div>
  );
}
