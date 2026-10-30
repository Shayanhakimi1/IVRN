import type { MeasureProgress } from "@/modules/progress/service";
import type { GoalMeasure } from "./goal-forms";

type Published = {
  id: string;
  measureCode: string;
  labelFa: string;
  unitCode: string | null;
  dataType: string;
  directionOfBetterment: string;
  min: number | null;
  max: number | null;
  decimals: number;
  options: { value: number; labelFa: string; definitionFa?: string | null }[];
};

/** Published measures for the goal form, each with this episode's latest value of it. */
export function toGoalMeasures(published: Published[], progress: MeasureProgress[]): GoalMeasure[] {
  return published
    .filter((m) => m.dataType !== "text")
    .map((m) => {
      const p = progress.find((x) => x.id === m.id || x.code === m.measureCode);
      const latest = (p?.series ?? [])
        .map((s) => ({ s, point: s.summary.latest }))
        .filter((x) => x.point && x.point.value !== null)
        .sort((a, b) => (a.point!.date < b.point!.date ? 1 : -1))[0];
      return {
        id: m.id,
        code: m.measureCode,
        label: m.labelFa,
        unit: m.unitCode,
        dataType: m.dataType,
        direction: m.directionOfBetterment,
        min: m.min,
        max: m.max,
        decimals: m.decimals,
        levels: m.options,
        latest: latest ? { value: latest.point!.value!, date: latest.point!.date, side: latest.s.side, limb: latest.s.limb, context: latest.s.context } : null,
      };
    });
}
