import type { Plan, PlanItem } from "@/lib/api/client";

/** A phase's colour: the label tokens in turn, so neighbouring phases differ. */
const COLORS = ["blue", "violet", "teal", "orange", "pink", "green", "indigo", "amber", "cyan", "red", "lime"] as const;
export const phaseColor = (index: number) => `var(--label-${COLORS[index % COLORS.length]})`;

export type Phase = { item: PlanItem; number: string; index: number; children: { item: PlanItem; number: string }[] };
/** The root in order: phases (numbered from 0, as in a WBS) and root milestones. */
export type Root = Phase | { item: PlanItem; number: string; index: -1; children: [] };

export function tree(plan: Plan): Root[] {
  const kids = (id: number | null) => plan.items.filter((i) => i.parent_id === id);
  let phases = 0;
  return kids(null).map((item) => {
    if (item.kind !== "phase") return { item, number: "", index: -1, children: [] };
    const index = phases++;
    let steps = 0;
    return {
      item,
      number: String(index),
      index,
      children: kids(item.id).map((c) => ({ item: c, number: c.kind === "step" ? `${index}.${++steps}` : "" })),
    };
  });
}

/** A step's hours for one person, counted `frequency` times. */
export const stepHours = (step: PlanItem, personId?: number) =>
  step.frequency * (personId === undefined ? Object.values(step.hours).reduce((a, b) => a + b, 0) : (step.hours[personId] ?? 0));

/** Hours of a set of steps, for one person or everyone. */
export const sum = (steps: PlanItem[], personId?: number) =>
  steps.filter((s) => s.kind === "step").reduce((n, s) => n + stepHours(s, personId), 0);
