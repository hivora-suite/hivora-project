"use client";

import { ChevronDown, ChevronsDownUp, ChevronsUpDown, Diamond, Flag, ListTree, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { useAsk } from "@/components/ask";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { addDays, iso, parse, weekStart } from "@/features/planning/dates";
import type { Plan, PlanItem, Project } from "@/lib/api/client";
import { planApi, usePlan, useProjectMutation } from "@/lib/api/hooks";
import { useI18n } from "@/lib/i18n";
import { readPref, writePref } from "@/lib/prefs";
import { cn } from "@/lib/utils";

import { phaseColor, tree } from "./model";

const ROW = 44;
const LABEL = 320;
const ZOOMS = { day: 34, week: 15, month: 5 } as const;
type Zoom = keyof typeof ZOOMS;
type Span = { from: string; to: string };
type Row = { item: PlanItem; number: string; color: string; child: boolean; span: Span | null };
type Grab = { id: number; mode: "move" | "start" | "end" | "create" | "link"; x: number; y: number; day: number; span: Span | null };
type Preview = Span & { id: number; saving?: boolean };

const DAY = 864e5;
const diff = (a: Date, b: string) => Math.round((parse(b).getTime() - a.getTime()) / DAY);
const shift = (day: string, n: number) => iso(addDays(parse(day), n));
const own = (i: PlanItem): Span | null => (i.start_date ? { from: i.start_date, to: i.end_date ?? i.start_date } : null);

/** The span after a drag of `n` days: both ends (move), or one, never past the other. */
function moved(s: Span, mode: Grab["mode"], n: number): Span {
  const from = mode === "end" ? s.from : shift(s.from, n);
  const to = mode === "start" ? s.to : shift(s.to, n);
  if (from <= to) return { from, to };
  return mode === "start" ? { from: to, to } : { from, to: from };
}

/** An SVG path through `points`, its corners rounded (radius 6, less on short legs). */
function rounded(points: [number, number][]): string {
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i - 1];
    const [cx, cy] = points[i];
    const [nx, ny] = points[i + 1];
    const r = Math.min(6, Math.hypot(cx - px, cy - py) / 2, Math.hypot(nx - cx, ny - cy) / 2);
    const inX = cx - Math.sign(cx - px) * r;
    const inY = cy - Math.sign(cy - py) * r;
    const outX = cx + Math.sign(nx - cx) * r;
    const outY = cy + Math.sign(ny - cy) * r;
    d += ` L${inX},${inY} Q${cx},${cy} ${outX},${outY}`;
  }
  const [px, py] = points.at(-2)!;
  const [lx, ly] = points.at(-1)!;
  return `${d} L${lx - Math.sign(lx - px) * 2},${ly - Math.sign(ly - py) * 2}`; // the arrowhead ends on the bar
}

/** A project's Gantt chart (D41): the WBS's phases and steps, never their hours, with
 *  milestones and finish-to-start dependencies; moving a line pushes the lines after it.
 *  `still`: whole, without inner scroll, its toolbar left out of exports (D43). */
export function Gantt({ project, still }: { project: Project; still?: boolean }) {
  const { t, lang, errorMessage } = useI18n();
  const ask = useAsk();
  const id = project.id;
  const { data: plan, error } = usePlan(id);
  const update = useProjectMutation(planApi.updateItem);
  const addItem = useProjectMutation(planApi.addItem);
  const link = useProjectMutation(planApi.link);
  const unlink = useProjectMutation(planApi.unlink);
  const canEdit = project.role !== "viewer" && !project.archived;
  const [zoom, setZoomState] = useState<Zoom>(() => (Object.keys(ZOOMS) as Zoom[]).find((z) => z === readPref("gantt.zoom")) ?? "day");
  const [folded, setFolded] = useState<number[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [draft, setDraft] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const grab = useRef<Grab | null>(null);
  const dragged = useRef(false); // the click that ends a drag does not open the line
  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const today = iso(new Date());
  const W = ZOOMS[zoom];

  // The period: from the project start to its end (D44), stretched to show a line dated outside;
  // without an end, to every date of the plan and today, with room after.
  const start = project.start_date;
  const end = project.end_date ?? null;
  const dates = (plan?.items ?? []).flatMap((i) => [i.start_date, i.end_date]).filter((d): d is string => !!d);
  const lo = [start, ...dates].sort()[0];
  const hi = [end ?? today, ...dates].sort().at(-1)!;
  const first = parse(lo);
  const outsideOf = (s: Span | null) => (!s ? null : s.from < start ? t("gantt.beforeStart") : end && s.to > end ? t("gantt.afterEnd") : null);
  const flag = (s: Span | null) => (outsideOf(s) ? ` · ${outsideOf(s)}` : "");
  const count = end ? diff(first, hi) + 1 : Math.max(zoom === "month" ? 365 : zoom === "week" ? 140 : 70, diff(first, hi) + (zoom === "month" ? 90 : 35));
  const width = count * W;
  const x = (day: string) => diff(first, day) * W;

  const scrollToToday = () => {
    scroller.current?.scrollTo({ left: Math.max(0, x(today) - 3 * W - 120), behavior: "smooth" });
  };
  const loaded = !!plan;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once loaded, and when the scale changes
  useEffect(scrollToToday, [zoom, loaded]);
  // The chart fills the screen down to its bottom, the page itself never scrolls; again when the window or anything above changes size.
  const [height, setHeight] = useState<number>();
  const filled = !!plan?.items.length;
  useEffect(() => {
    const fit = () => {
      const el = scroller.current;
      const wrap = el?.parentElement;
      const main = el?.closest("main");
      if (!el || !wrap || !main) return;
      // Whatever the page shows under the chart: the legend, the wrapper's margin, the page's padding.
      const below =
        wrap.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom + parseFloat(getComputedStyle(wrap).marginBottom) + parseFloat(getComputedStyle(main).paddingBottom);
      setHeight(Math.max(320, Math.floor(window.innerHeight - el.getBoundingClientRect().top - window.scrollY - below)));
    };
    if (still) return;
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(document.body);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [loaded, filled, still]);

  if (!plan) return error ? <Alert tone="danger">{errorMessage(error)}</Alert> : null;

  const spanOf = (i: PlanItem): Span | null => (preview?.id === i.id ? preview : own(i));
  const roots = tree(plan);
  const rows: Row[] = [];
  for (const root of roots) {
    if (root.item.kind !== "phase") {
      rows.push({ item: root.item, number: "", color: "var(--foreground)", child: false, span: spanOf(root.item) });
      continue;
    }
    const color = phaseColor(root.index);
    const spans = root.children.map((c) => spanOf(c.item)).filter((s): s is Span => !!s);
    const span = spans.length ? { from: spans.map((s) => s.from).sort()[0], to: spans.map((s) => s.to).sort().at(-1)! } : null;
    rows.push({ item: root.item, number: root.number, color, child: false, span });
    if (!folded.includes(root.item.id)) for (const c of root.children) rows.push({ item: c.item, number: c.number, color, child: true, span: spanOf(c.item) });
  }
  const at = new Map(rows.map((r, i) => [r.item.id, i]));
  const failure = error ?? [update, addItem, link, unlink].find((m) => m.error)?.error;
  const setZoom = (z: Zoom) => {
    setZoomState(z);
    writePref("gantt.zoom", z);
  };

  /** Saves new dates, the line staying there, busy, until the server (which pushes the next ones) answers. */
  const save = (item: PlanItem, s: Span) => {
    setPreview({ id: item.id, ...s, saving: true });
    const dates = item.kind === "milestone" ? { start_date: s.from } : { start_date: s.from, end_date: s.to };
    update.mutate({ id, itemId: item.id, ...dates }, { onSettled: () => setPreview(null) });
  };
  const dayAt = (clientX: number) => Math.floor((clientX - body.current!.getBoundingClientRect().left) / W);
  const point = (e: PointerEvent) => {
    const box = body.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  const down = (e: PointerEvent<HTMLElement>, item: PlanItem, mode: Grab["mode"]) => {
    if (!canEdit || preview || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const span = own(item);
    grab.current = { id: item.id, mode, x: e.clientX, y: e.clientY, day: dayAt(e.clientX), span };
    if (mode === "link" && span) {
      const p = point(e);
      setDraft({ x1: p.x, y1: p.y, x2: p.x, y2: p.y });
    } else if (mode === "create") {
      const day = iso(addDays(first, grab.current.day));
      setPreview({ id: item.id, from: day, to: day });
    }
  };
  const move = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    if (g.mode === "link") return setDraft((d) => d && { ...d, ...{ x2: point(e).x, y2: point(e).y } });
    if (g.mode === "create") {
      const a = g.day;
      const b = dayAt(e.clientX);
      return setPreview({ id: g.id, from: iso(addDays(first, Math.min(a, b))), to: iso(addDays(first, Math.max(a, b))) });
    }
    if (g.span) setPreview({ id: g.id, ...moved(g.span, g.mode, Math.round((e.clientX - g.x) / W)) });
  };
  const up = (e: PointerEvent) => {
    const g = grab.current;
    grab.current = null;
    if (!g) return;
    const item = plan.items.find((i) => i.id === g.id)!;
    if (g.mode === "link") {
      setDraft(null);
      const target = Number((document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-plan-item]") as HTMLElement | null)?.dataset.planItem);
      dragged.current = true;
      if (target && target !== g.id) link.mutate({ id, from_id: g.id, to_id: target });
      return;
    }
    if (g.mode === "create") {
      const [a, b] = [g.day, dayAt(e.clientX)].sort((m, n) => m - n);
      return save(item, { from: iso(addDays(first, a)), to: iso(addDays(first, b)) });
    }
    const n = Math.round((e.clientX - g.x) / W);
    dragged.current = n !== 0;
    if (n && g.span) save(item, moved(g.span, g.mode, n));
    else setPreview(null);
  };
  const cancel = () => {
    grab.current = null;
    setDraft(null);
    setPreview(null);
  };
  const keys = (e: KeyboardEvent, item: PlanItem) => {
    const s = own(item);
    if (!canEdit || preview || !s || !e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    save(item, moved(s, e.shiftKey && item.kind === "step" ? "end" : "move", e.key === "ArrowLeft" ? -1 : 1));
  };
  const open = (item: PlanItem) => (dragged.current ? (dragged.current = false) : setOpenId(item.id));
  const pointer = { onPointerMove: move, onPointerUp: up, onPointerCancel: cancel };

  const newMilestone = async () => {
    const title = await ask({ title: t("gantt.newMilestone"), action: t("wbs.add"), field: { label: t("wbs.title"), max: 200 } });
    if (title) addItem.mutate({ id, kind: "milestone", title, start_date: today < start ? start : end && today > end ? end : today });
  };
  const removeLink = async (a: PlanItem, b: PlanItem) => {
    if ((await ask({ title: t("gantt.unlink", { from: a.title, to: b.title }), action: t("common.delete"), danger: true })) !== null) unlink.mutate({ id, from_id: a.id, to_id: b.id });
  };

  // The header: months over days (day zoom), months over weeks, or years over months.
  const days = Array.from({ length: count }, (_, i) => addDays(first, i));
  const groups = (key: (d: Date) => string, label: (d: Date) => string) =>
    days.reduce<{ key: string; label: string; start: number; n: number }[]>((all, d, i) => {
      const k = key(d);
      if (all.at(-1)?.key === k) all.at(-1)!.n++;
      else all.push({ key: k, label: label(d), start: i, n: 1 });
      return all;
    }, []);
  const month = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;
  const top =
    zoom === "month"
      ? groups((d) => String(d.getFullYear()), (d) => String(d.getFullYear()))
      : groups(month, (d) => d.toLocaleDateString(lang, { month: "long", year: "numeric" }));
  const bottom =
    zoom === "month"
      ? groups(month, (d) => d.toLocaleDateString(lang, { month: "short" }))
      : zoom === "week"
        ? groups(
            (d) => iso(weekStart(d)),
            (d) => {
              const thursday = addDays(weekStart(d), 3);
              const week = Math.ceil(((thursday.getTime() - new Date(thursday.getFullYear(), 0, 1).getTime()) / DAY + 1) / 7);
              return t("gantt.week", { n: week });
            },
          )
        : days.map((d, i) => ({ key: iso(d), label: String(d.getDate()), start: i, n: 1 }));

  // Dependency arrows, as rounded elbows. With room after the first line: out of its end,
  // down, into the next one. Without (the next one starts right after): out of the underside
  // of the first line's last day, straight down, then into the next one's start.
  const arrows = plan.links.flatMap((l) => {
    const a = rows[at.get(l.from_id) ?? -1];
    const b = rows[at.get(l.to_id) ?? -1];
    if (!a?.span || !b?.span) return [];
    const half = W / 2;
    const aStart = a.item.kind === "milestone" ? x(a.span.from) + half - 9 : x(a.span.from);
    const x1 = a.item.kind === "milestone" ? x(a.span.from) + half + 9 : x(a.span.to) + W;
    const x2 = b.item.kind === "milestone" ? x(b.span.from) + half - 9 : x(b.span.from);
    const y1 = (at.get(l.from_id)! + 0.5) * ROW;
    const y2 = (at.get(l.to_id)! + 0.5) * ROW;
    const down = y2 >= y1 ? 1 : -1;
    const edge = a.item.kind === "milestone" ? 9 : 14; // half the bar's height
    const bEdge = b.item.kind === "milestone" ? 9 : 14;
    const bEnd = b.item.kind === "milestone" ? x2 + 18 : x(b.span.to) + W;
    // Lines too close for a bend (one ends the 25th, the next starts the 26th): out of the first,
    // then straight down into the top of the next, near its start, or its middle when short.
    let drop = Math.max(x1 + 8, x2 + 4);
    if (drop > bEnd - 3) drop = (x2 + bEnd) / 2;
    let points: [number, number][];
    if (x2 >= x1 + 18) points = [[x1, y1], [x1 + 9, y1], [x1 + 9, y2], [x2, y2]];
    else if (drop >= x1 + 2) points = [[x1, y1], [drop, y1], [drop, y2 - down * bEdge]];
    else if (drop >= x1 - 2) points = [[drop, y1 + down * edge], [drop, y2 - down * bEdge]];
    else if (x2 >= aStart + 16) {
      const from = Math.max(aStart + 8, Math.min(x1 - 8, x2 - 12));
      points = [[from, y1 + down * edge], [from, y2], [x2, y2]];
    } else {
      const lane = y2 - down * (ROW / 2);
      points = [[x1, y1], [x1 + 9, y1], [x1 + 9, lane], [x2 - 12, lane], [x2 - 12, y2], [x2, y2]];
    }
    return [{ key: `${l.from_id}-${l.to_id}`, d: rounded(points), a: a.item, b: b.item }];
  });

  const hasSteps = plan.items.length > 0;
  const zoomLabel: Record<Zoom, Parameters<typeof t>[0]> = { day: "gantt.zoom.day", week: "gantt.zoom.week", month: "gantt.zoom.month" };

  return (
    <div className="mb-8 grid gap-5">
      {failure && <Alert tone="danger">{errorMessage(failure)}</Alert>}
      <div data-no-export className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={scrollToToday}>
          {t("planning.today")}
        </Button>
        <div role="group" aria-label={t("gantt.zoom")} className="flex rounded-md border p-0.5">
          {(Object.keys(ZOOMS) as Zoom[]).map((z) => (
            <button
              key={z}
              type="button"
              aria-pressed={zoom === z}
              onClick={() => setZoom(z)}
              className={cn("rounded px-2.5 py-1 text-sm transition-colors", zoom === z ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {t(zoomLabel[z])}
            </button>
          ))}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={folded.length ? t("gantt.unfoldAll") : t("gantt.foldAll")}
          title={folded.length ? t("gantt.unfoldAll") : t("gantt.foldAll")}
          onClick={() => setFolded(folded.length ? [] : plan.items.filter((i) => i.kind === "phase").map((i) => i.id))}
        >
          {folded.length ? <ChevronsUpDown /> : <ChevronsDownUp />}
        </Button>
        {canEdit && (
          <Button variant="outline" className="ml-auto" onClick={newMilestone}>
            <Diamond /> {t("gantt.newMilestone")}
          </Button>
        )}
      </div>

      {!hasSteps ? (
        <Card className="grid place-items-center gap-4 px-10 py-16 text-center">
          <ListTree className="size-10 text-muted-foreground" />
          <p className="max-w-md text-sm text-muted-foreground">{t("gantt.empty")}</p>
          <Button asChild variant="outline">
            <Link href={`/project/wbs/?id=${id}`}>{t("gantt.toWbs")}</Link>
          </Button>
        </Card>
      ) : (
        <div ref={scroller} className={cn("surface relative rounded-xl border", !still && "overflow-auto")} style={still ? undefined : { height }}>
          <div className="relative flex min-h-full select-none flex-col" style={{ width: LABEL + width }}>
            {/* Header: sticky on top, its corner sticky on both axes. */}
            <div className="sticky top-0 z-30 flex border-b bg-card">
              <div className="sticky left-0 z-10 flex w-[320px] shrink-0 items-end border-r bg-card px-4 pb-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t("gantt.lines")}
              </div>
              <div className="relative h-16 shrink-0" style={{ width }}>
                {top.map((g) => (
                  <div key={g.key} className="absolute top-0 flex h-8 items-center border-l px-2.5 text-xs font-semibold first-letter:uppercase" style={{ left: g.start * W, width: g.n * W }}>
                    <span className="sticky left-[332px] truncate first-letter:uppercase">{g.label}</span>
                  </div>
                ))}
                {bottom.map((g) => {
                  const day = days[g.start];
                  return (
                    <div
                      key={g.key}
                      className={cn(
                        "absolute bottom-0 flex h-8 items-center justify-center border-l border-t text-[11px] tabular-nums text-muted-foreground",
                        zoom === "day" && iso(day) === today && "font-semibold text-primary",
                        zoom !== "day" && "justify-start px-1.5",
                      )}
                      style={{ left: g.start * W, width: g.n * W }}
                    >
                      {g.label}
                    </div>
                  );
                })}
                {today >= lo && today <= hi && <div aria-hidden className="absolute bottom-0 h-2 w-2 -translate-x-1/2 rotate-45 bg-primary" style={{ left: x(today) + W / 2, bottom: -4 }} />}
              </div>
            </div>

            <div className="flex flex-1">
              {/* Lines: the WBS's numbers and titles, sticky on the left. */}
              <div className="sticky left-0 z-20 w-[320px] shrink-0 border-r bg-card">
                {rows.map((r) => {
                  const phase = r.item.kind === "phase";
                  return (
                    <div key={r.item.id} className={cn("flex items-center gap-2.5 border-b border-border/50 pr-4", r.child ? "pl-10" : "pl-4", phase && "bg-muted/40")} style={{ height: ROW }}>
                      {phase ? (
                        <button
                          type="button"
                          aria-expanded={!folded.includes(r.item.id)}
                          aria-label={folded.includes(r.item.id) ? t("gantt.unfold", { name: r.item.title }) : t("gantt.fold", { name: r.item.title })}
                          onClick={() => setFolded((f) => (f.includes(r.item.id) ? f.filter((x) => x !== r.item.id) : [...f, r.item.id]))}
                          className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <ChevronDown className={cn("size-4 transition-transform duration-200", folded.includes(r.item.id) && "-rotate-90")} />
                        </button>
                      ) : r.item.kind === "milestone" ? (
                        <Diamond aria-hidden className="size-3.5 shrink-0" style={{ color: r.color, fill: r.color }} />
                      ) : null}
                      {r.number && (
                        <span className="w-8 shrink-0 font-mono text-xs text-muted-foreground" style={phase ? { color: r.color } : undefined}>
                          {r.number}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => (phase ? null : setOpenId(r.item.id))}
                        disabled={phase}
                        title={r.item.title}
                        className={cn("min-w-0 flex-1 truncate text-left text-sm", phase ? "font-semibold" : "hover:text-primary")}
                      >
                        {r.item.title}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* The timeline: background, bars, arrows. */}
              <div ref={body} className="relative shrink-0" style={{ width, minHeight: rows.length * ROW }}>
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage: zoom === "month" ? undefined : "linear-gradient(to right, color-mix(in oklch, var(--border) 70%, transparent) 1px, transparent 1px)",
                    backgroundSize: `${zoom === "day" ? W : 7 * W}px 100%`,
                    backgroundPosition: `${x(iso(weekStart(first)))}px 0`,
                  }}
                />
                {lo < start && (
                  <div
                    title={t("gantt.beforeStart")}
                    className="absolute inset-y-0 left-0 border-r-2 border-dashed border-danger/50"
                    style={{ width: x(start), background: "repeating-linear-gradient(135deg, color-mix(in oklch, var(--muted) 80%, transparent) 0 6px, transparent 6px 12px)" }}
                  />
                )}
                {end && hi > end && (
                  <div
                    title={t("gantt.afterEnd")}
                    className="absolute inset-y-0 right-0 border-l-2 border-dashed border-danger/50"
                    style={{ left: x(end) + W, background: "repeating-linear-gradient(135deg, color-mix(in oklch, var(--muted) 80%, transparent) 0 6px, transparent 6px 12px)" }}
                  />
                )}
                {zoom !== "month" &&
                  days.map((d, i) =>
                    d.getDay() === 6 ? <div key={i} aria-hidden className="pointer-events-none absolute inset-y-0 bg-muted/60" style={{ left: i * W, width: 2 * W }} /> : null,
                  )}
                {zoom === "month" && bottom.map((g) => <div key={g.key} aria-hidden className="pointer-events-none absolute inset-y-0 border-l border-border/70" style={{ left: g.start * W }} />)}
                {today >= lo && today <= hi && <div aria-hidden className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-primary/70" style={{ left: x(today) + W / 2 - 1 }} />}

                {rows.map((r, i) => {
                  const s = r.span;
                  const busy = preview?.id === r.item.id && !!preview.saving;
                  const top = i * ROW;
                  const common = {
                    "data-plan-item": r.item.id,
                    "aria-busy": busy,
                    tabIndex: 0,
                    role: "button",
                    onKeyDown: (e: KeyboardEvent) => (e.key === "Enter" ? open(r.item) : keys(e, r.item)),
                    onClick: () => open(r.item),
                    ...pointer,
                  };
                  return (
                    <div key={r.item.id} className="group/row absolute inset-x-0 border-b border-border/50 hover:bg-muted/25" style={{ top, height: ROW }}>
                      {r.item.kind === "phase" && s && (
                        <div aria-hidden className="absolute top-[17px] h-2.5" style={{ left: x(s.from), width: x(s.to) - x(s.from) + W, background: r.color, clipPath: "polygon(0 0, 100% 0, 100% 100%, calc(100% - 6px) 55%, 6px 55%, 0 100%)" }} />
                      )}
                      {r.item.kind === "step" && !s && canEdit && (
                        <div
                          className="absolute inset-0 flex cursor-crosshair items-center opacity-0 transition-opacity group-hover/row:opacity-100"
                          onPointerDown={(e) => down(e, r.item, "create")}
                          {...pointer}
                        >
                          <span className="pointer-events-none sticky left-[334px] ml-2 text-xs text-muted-foreground">{t("gantt.drawHint")}</span>
                        </div>
                      )}
                      {r.item.kind === "step" && s && (
                        <div
                          {...common}
                          aria-label={`${r.number} ${r.item.title} · ${s.from} → ${s.to}${flag(s)}`}
                          title={`${r.item.title} · ${s.from} → ${s.to}${flag(s)}`}
                          onPointerDown={(e) => down(e, r.item, "move")}
                          className={cn(
                            "group/bar absolute top-[8px] flex h-7 items-center rounded-md text-xs font-medium shadow-sm outline-none ring-offset-1 transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring",
                            canEdit && (grab.current?.id === r.item.id ? "cursor-grabbing" : "cursor-grab"),
                            busy && "animate-pulse",
                            !!outsideOf(s) && "ring-2 ring-danger",
                          )}
                          style={{
                            left: x(s.from),
                            width: x(s.to) - x(s.from) + W,
                            background: `color-mix(in oklch, ${r.color} 78%, var(--card))`,
                            color: "white",
                          }}
                        >
                          {x(s.to) - x(s.from) + W >= 90 && <span className="truncate px-2.5">{r.item.title}</span>}
                          {canEdit && (
                            <>
                              <span className="absolute inset-y-0 left-0 w-2 cursor-ew-resize rounded-l-md hover:bg-black/15" onPointerDown={(e) => down(e, r.item, "start")} {...pointer} />
                              <span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-md hover:bg-black/15" onPointerDown={(e) => down(e, r.item, "end")} {...pointer} />
                              <span
                                title={t("gantt.linkHint")}
                                className="absolute -right-4 top-1/2 size-3 -translate-y-1/2 cursor-crosshair rounded-full border-2 bg-card opacity-0 transition-opacity group-hover/bar:opacity-100"
                                style={{ borderColor: r.color }}
                                onPointerDown={(e) => down(e, r.item, "link")}
                                {...pointer}
                              />
                            </>
                          )}
                        </div>
                      )}
                      {r.item.kind === "step" && s && x(s.to) - x(s.from) + W < 90 && (
                        <span className="pointer-events-none absolute top-[14px] whitespace-nowrap text-xs text-muted-foreground" style={{ left: x(s.to) + W + 20 }}>
                          {r.item.title}
                        </span>
                      )}
                      {r.item.kind === "milestone" && s && (
                        <>
                          <div
                            {...common}
                            aria-label={`${t("gantt.milestone")} ${r.item.title} · ${s.from}${flag(s)}`}
                            title={`${r.item.title} · ${s.from}${flag(s)}`}
                            onPointerDown={(e) => down(e, r.item, "move")}
                            className={cn("group/bar absolute top-[13px] size-[18px] rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", canEdit && "cursor-grab", busy && "animate-pulse", !!outsideOf(s) && "ring-2 ring-danger")}
                            style={{ left: x(s.from) + W / 2 - 9 }}
                          >
                            <span className="absolute inset-[2px] rotate-45 rounded-[3px] shadow-sm" style={{ background: r.color }} />
                            {canEdit && (
                              <span
                                title={t("gantt.linkHint")}
                                className="absolute -right-3.5 top-1/2 size-3 -translate-y-1/2 cursor-crosshair rounded-full border-2 bg-card opacity-0 transition-opacity group-hover/bar:opacity-100"
                                style={{ borderColor: r.color }}
                                onPointerDown={(e) => down(e, r.item, "link")}
                                {...pointer}
                              />
                            )}
                          </div>
                          <span className="pointer-events-none absolute top-[14px] flex items-center gap-1.5 whitespace-nowrap text-xs font-medium" style={{ left: x(s.from) + W / 2 + 18 }}>
                            <Flag aria-hidden className="size-3" style={{ color: r.color }} />
                            {r.item.title}
                          </span>
                        </>
                      )}
                    </div>
                  );
                })}

                <svg className="pointer-events-none absolute inset-0 z-[5] overflow-visible" width={width} height={rows.length * ROW}>
                  <defs>
                    <marker id="gantt-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                      <path d="M0,0 L8,4 L0,8 z" fill="var(--muted-foreground)" />
                    </marker>
                  </defs>
                  {arrows.map((a) => (
                    <g key={a.key} className="group/arrow">
                      <path d={a.d} fill="none" stroke="var(--muted-foreground)" strokeWidth={1.5} markerEnd="url(#gantt-arrow)" className="transition-[stroke] group-hover/arrow:stroke-[var(--primary)]" />
                      {canEdit && (
                        <path d={a.d} fill="none" stroke="transparent" strokeWidth={10} className="cursor-pointer" style={{ pointerEvents: "stroke" }} onClick={() => removeLink(a.a, a.b)}>
                          <title>{t("gantt.unlinkHint", { from: a.a.title, to: a.b.title })}</title>
                        </path>
                      )}
                    </g>
                  ))}
                  {draft && <line x1={draft.x1} y1={draft.y1} x2={draft.x2} y2={draft.y2} stroke="var(--primary)" strokeWidth={2} strokeDasharray="5 4" />}
                </svg>
              </div>
            </div>
          </div>
        </div>
      )}

      {hasSteps && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-8 bg-foreground/70" style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%, calc(100% - 5px) 55%, 5px 55%, 0 100%)" }} />
            {t("gantt.legend.phase")}
          </span>
          <span className="flex items-center gap-2">
            <span className="h-3 w-8 rounded bg-[color-mix(in_oklch,var(--label-blue)_78%,var(--card))]" />
            {t("gantt.legend.step")}
          </span>
          <span className="flex items-center gap-2">
            <span className="size-2.5 rotate-45 rounded-[2px] bg-foreground/70" />
            {t("gantt.milestone")}
          </span>
          <span className="flex items-center gap-2">
            <svg width="28" height="10" aria-hidden>
              <path d="M0,5 H24" stroke="currentColor" strokeWidth="1.5" />
              <path d="M20,1 L27,5 L20,9 z" fill="currentColor" />
            </svg>
            {t("gantt.legend.link")}
          </span>
          {canEdit && <span className="basis-full pt-1 leading-relaxed">{t("gantt.hint")}</span>}
        </div>
      )}

      <LineDialog plan={plan} project={project} item={plan.items.find((i) => i.id === openId)} canEdit={canEdit} onClose={() => setOpenId(null)} />
    </div>
  );
}

/** A step's or milestone's details: title, dates, what it waits for. */
function LineDialog({ plan, project, item, canEdit, onClose }: { plan: Plan; project: Project; item?: PlanItem; canEdit: boolean; onClose: () => void }) {
  const { t, errorMessage } = useI18n();
  const ask = useAsk();
  const id = project.id;
  const update = useProjectMutation(planApi.updateItem);
  const link = useProjectMutation(planApi.link);
  const unlink = useProjectMutation(planApi.unlink);
  const remove = useProjectMutation(planApi.deleteItem);
  const failure = [update, link, unlink, remove].find((m) => m.error)?.error;
  if (!item) return null;
  const byId = new Map(plan.items.map((i) => [i.id, i]));
  const before = plan.links.filter((l) => l.to_id === item.id).map((l) => byId.get(l.from_id)!);
  const after = plan.links.filter((l) => l.from_id === item.id).map((l) => byId.get(l.to_id)!);
  const choices = plan.items.filter((i) => i.kind !== "phase" && i.id !== item.id && !before.includes(i));
  const milestone = item.kind === "milestone";
  const setDates = (b: { start_date?: string | null; end_date?: string | null }) => update.mutate({ id, itemId: item.id, ...b });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={milestone ? t("gantt.milestone") : t("gantt.step")} closeLabel={t("common.close")}>
        {failure && <Alert tone="danger">{errorMessage(failure)}</Alert>}
        <div className="grid gap-2">
          <Label htmlFor="line-title">{t("wbs.title")}</Label>
          <Input
            id="line-title"
            key={item.title}
            defaultValue={item.title}
            disabled={!canEdit}
            onBlur={(e) => e.currentTarget.value.trim() && e.currentTarget.value.trim() !== item.title && update.mutate({ id, itemId: item.id, title: e.currentTarget.value.trim() })}
          />
        </div>
        {milestone ? (
          <div className="grid gap-1.5">
            <Label htmlFor="line-start">{t("gantt.date")}</Label>
            <Input id="line-start" type="date" min={project.start_date} max={project.end_date ?? undefined} key={item.start_date} defaultValue={item.start_date ?? ""} disabled={!canEdit} onChange={(e) => e.currentTarget.value && setDates({ start_date: e.currentTarget.value })} />
          </div>
        ) : (
          <form
            key={`${item.start_date}|${item.end_date}`} // dates pushed by another line show here
            className="grid grid-cols-2 gap-3"
            onChange={(e) => {
              // Both fields as they are now: the plan read before the first change may be stale.
              const f = e.currentTarget.elements as unknown as { start: HTMLInputElement; end: HTMLInputElement };
              const [a, b] = [f.start.value || f.end.value, f.end.value || f.start.value].sort();
              if (a) setDates({ start_date: a, end_date: b });
            }}
            onSubmit={(e) => e.preventDefault()}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="line-start">{t("planning.start")}</Label>
              <Input id="line-start" name="start" type="date" min={project.start_date} max={project.end_date ?? undefined} defaultValue={item.start_date ?? ""} disabled={!canEdit} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="line-end">{t("planning.end")}</Label>
              <Input id="line-end" name="end" type="date" min={project.start_date} max={project.end_date ?? undefined} defaultValue={item.end_date ?? ""} disabled={!canEdit} />
            </div>
            {canEdit && item.start_date && (
              <button
                type="button"
                className="col-span-2 justify-self-start text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                onClick={() => setDates({ start_date: null, end_date: null })}
              >
                {t("gantt.clearDates")}
              </button>
            )}
          </form>
        )}

        <div className="grid gap-2.5 border-t pt-5">
          <h3 className="text-sm font-semibold">{t("gantt.waitsFor")}</h3>
          {before.length === 0 && <p className="text-sm text-muted-foreground">{t("gantt.nothingBefore")}</p>}
          <ul className="grid gap-1">
            {before.map((b) => (
              <li key={b.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{b.title}</span>
                {canEdit && (
                  <button type="button" aria-label={t("gantt.unlinkHint", { from: b.title, to: item.title })} className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => unlink.mutate({ id, from_id: b.id, to_id: item.id })}>
                    <X className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {canEdit && choices.length > 0 && (
            <Select aria-label={t("gantt.addBefore")} value="" onChange={(e) => e.currentTarget.value && link.mutate({ id, from_id: Number(e.currentTarget.value), to_id: item.id })}>
              <option value="">{t("gantt.addBefore")}</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Select>
          )}
          {after.length > 0 && <p className="text-xs text-muted-foreground">{t("gantt.thenComes", { names: after.map((a) => a.title).join(", ") })}</p>}
        </div>

        {canEdit && milestone && (
          <div className="flex justify-end">
            <Button
              variant="destructive"
              onClick={async () => {
                if ((await ask({ title: t("gantt.deleteMilestone", { name: item.title }), action: t("common.delete"), danger: true })) === null) return;
                remove.mutate({ id, itemId: item.id }, { onSuccess: onClose });
              }}
            >
              <Trash2 /> {t("common.delete")}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
