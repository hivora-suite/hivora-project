"use client";

import { CalendarDays, ChartGantt, FileImage, FileSpreadsheet, FileText, ListTree, SquareKanban, Users } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Board } from "@/features/board/board";
import { Gantt } from "@/features/plan/gantt";
import { stepHours, sum, tree } from "@/features/plan/model";
import { Wbs } from "@/features/plan/wbs";
import { Calendar } from "@/features/planning/calendar";
import type { Project } from "@/lib/api/client";
import { useBoard, useEvents, useMembers, usePlan } from "@/lib/api/hooks";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

import { printPdf, saveCsv, savePng } from "./files";

type Key = "gantt" | "wbs" | "board" | "planning" | "members";
type Rows = (string | number | null | undefined)[][];
const ITEMS: { key: Key; label: MessageKey; icon: typeof Users }[] = [
  { key: "gantt", label: "project.tab.gantt", icon: ChartGantt },
  { key: "wbs", label: "project.tab.wbs", icon: ListTree },
  { key: "board", label: "project.tab.board", icon: SquareKanban },
  { key: "planning", label: "project.tab.planning", icon: CalendarDays },
  { key: "members", label: "project.tab.members", icon: Users },
];

/** The menu on the left of the Export and Budget tabs. */
export function SideNav<K extends string>({ label, items, value, onChange }: { label: string; items: { key: K; label: MessageKey; icon: typeof Users }[]; value: K; onChange: (k: K) => void }) {
  const { t } = useI18n();
  return (
    <nav data-no-export aria-label={label} className="grid content-start gap-1.5">
      {items.map(({ key, label: l, icon: Icon }) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={cn("flex items-center gap-2.5 rounded-md border px-3 py-2 text-left text-sm shadow-sm transition-colors", value === key ? "border-primary bg-primary/10 font-medium text-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground")}
        >
          <Icon className="size-4" /> {t(l)}
        </button>
      ))}
    </nav>
  );
}

/** The Export tab (D43): an element of the project, shown read-only as it will be exported, and its files. */
export function ExportScreen({ project }: { project: Project }) {
  const { t, lang, errorMessage } = useI18n();
  const [key, setKey] = useState<Key>("gantt");
  const [error, setError] = useState<unknown>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const { data: plan } = usePlan(project.id);
  const { data: board } = useBoard(project.id);
  const { data: events = [] } = useEvents(project.id);
  const { data: members = [] } = useMembers(project.id);
  const shown: Project = { ...project, role: "viewer" }; // the tabs' own components, without their edits
  const label = t(ITEMS.find((i) => i.key === key)!.label);
  const name = `${project.name} - ${label}`;
  const file = `${project.name}-${label}`.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase();
  const n = new Intl.NumberFormat(lang, { maximumFractionDigits: 2, useGrouping: false });
  const username = (id: number) => members.find((m) => m.user_id === id)?.username ?? "";

  const csv: Partial<Record<Key, () => Rows>> = {
    wbs: () => {
      if (!plan) return [];
      const people = plan.people;
      const days = (hours: number) => n.format(hours / plan.hours_per_day);
      const kind = (k: string) => t(k === "phase" ? "wbs.phase" : k === "step" ? "gantt.step" : "gantt.milestone");
      return [
        [t("wbs.number"), t("export.type"), t("wbs.title"), t("planning.start"), t("planning.end"), t("wbs.frequency"), ...people.map((p) => p.name), t("wbs.totalHours"), t("wbs.totalDays"), t("wbs.hypotheses")],
        ...tree(plan).flatMap((root) => {
          const steps = root.children.map((c) => c.item);
          const head = root.item.kind === "phase"
            ? [root.number, kind("phase"), root.item.title, "", "", "", ...people.map((p) => n.format(sum(steps, p.id))), n.format(sum(steps)), days(sum(steps)), ""]
            : ["", kind(root.item.kind), root.item.title, root.item.start_date, "", "", ...people.map(() => ""), "", "", ""];
          return [
            head,
            ...root.children.map(({ item, number }) =>
              item.kind === "step"
                ? [number, kind("step"), item.title, item.start_date, item.end_date, item.frequency, ...people.map((p) => n.format(stepHours(item, p.id))), n.format(stepHours(item)), days(stepHours(item)), item.hypotheses]
                : ["", kind(item.kind), item.title, item.start_date, "", "", ...people.map(() => ""), "", "", ""],
            ),
          ];
        }),
      ];
    },
    board: () => [
      [t("export.column"), t("board.taskTitle"), t("board.start"), t("board.due"), t("board.assignees"), t("board.labels"), t("board.finished")],
      ...(board?.tasks ?? []).map((task) => [
        board?.columns.find((c) => c.id === task.column_id)?.name,
        task.title,
        task.start_date,
        task.due_date,
        task.assignee_ids.map(username).join(", "),
        task.labels.map((l) => t(`board.label.${l}` as MessageKey)).join(", "),
        task.done ? t("export.yes") : "",
      ]),
    ],
    planning: () => [
      [t("export.type"), t("planning.eventTitle"), t("planning.start"), t("planning.end"), t("planning.startTime"), t("planning.endTime")],
      ...events.map((e) => [t("export.event"), e.title, e.start_date, e.end_date, e.start_time, e.end_time]),
      ...(board?.tasks ?? []).filter((task) => task.start_date || task.due_date).map((task) => [t("export.card"), task.title, task.start_date ?? task.due_date, task.due_date ?? task.start_date, "", ""]),
    ],
    members: () => [[t("users.username"), t("projects.role")], ...members.map((m) => [m.username, t(`projectRole.${m.role}`)])],
  };
  const rows = csv[key];

  const previews: Record<Key, ReactNode> = {
    gantt: <Gantt project={shown} still />,
    wbs: <Wbs project={shown} />,
    board: <Board project={shown} />,
    planning: <Calendar project={shown} />,
    members: (
      <Table>
        <THead>
          <Tr>
            <Th>{t("users.username")}</Th>
            <Th>{t("projects.role")}</Th>
          </Tr>
        </THead>
        <TBody>
          {members.map((m) => (
            <Tr key={m.user_id}>
              <Td>{m.username}</Td>
              <Td>{t(`projectRole.${m.role}`)}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    ),
  };

  const png = () => {
    setError(null);
    if (sheet.current) savePng(`${file}.png`, sheet.current).catch(setError);
  };

  return (
    <div className="mb-8 grid gap-5 md:grid-cols-[13rem_minmax(0,1fr)]">
      <SideNav label={t("export.items")} items={ITEMS} value={key} onChange={setKey} />
      <div className="grid min-w-0 content-start gap-3">
        <div data-no-export className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm text-muted-foreground">{t("export.hint")}</p>
          <Button onClick={() => sheet.current && printPdf(name, sheet.current)}>
            <FileText /> {t("export.pdf")}
          </Button>
          {rows && (
            <Button variant="outline" onClick={() => saveCsv(`${file}.csv`, rows())}>
              <FileSpreadsheet /> {t("export.csv")}
            </Button>
          )}
          <Button variant="outline" onClick={png}>
            <FileImage /> {t("export.png")}
          </Button>
        </div>
        {!!error && <Alert tone="danger">{errorMessage(error)}</Alert>}
        <div data-export-pane aria-label={t("export.preview")} role="region" className="max-h-[calc(100dvh-14rem)] overflow-auto rounded-xl border bg-background p-5">
          <div ref={sheet} data-export-sheet className="grid w-max min-w-full gap-4 bg-background">
            <h2 className="text-lg font-semibold">{name}</h2>
            {previews[key]}
          </div>
        </div>
      </div>
    </div>
  );
}
