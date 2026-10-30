import Link from "next/link";
import type { listGoals } from "@/modules/goals/service";
import { formatJalali } from "@/shared/dates/jalali";
import { Badge, StatusBadge } from "@/ui/components";
import { label } from "@/ui/labels";
import { GoalUpdateForm } from "./goal-forms";

type Goal = Awaited<ReturnType<typeof listGoals>>[number];

const TONE = { open: "blue", achieved: "green", not_achieved: "red", cancelled: "neutral" } as const;
const fmt = (v: number | null | undefined, unit: string | null) =>
  v == null ? "—" : `${v.toLocaleString("fa-IR", { maximumFractionDigits: 4 })}${unit && unit !== "score" ? ` ${unit}` : ""}`;

/**
 * Goals with the latest measured value of the same measure, limb and gait context.
 * No progress percentage: a composite "improvement" number has no validated basis (§10.3).
 */
export function GoalList({ goals, canManage, showPatient = false }: { goals: Goal[]; canManage: boolean; showPatient?: boolean }) {
  if (goals.length === 0) return <p className="text-sm text-ink-muted">هنوز هدفی برای این دوره ثبت نشده است.</p>;
  return (
    <ul className="divide-y divide-line-soft">
      {goals.map((g) => (
        <li key={g.id} className="py-3">
          <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
            <div className="min-w-48 flex-1">
              {showPatient ? (
                <Link href={`/episodes/${g.episodeId}`} className="text-xs font-semibold text-brand-700 hover:underline">
                  {g.patientName} · {label("track", g.primaryTrack)}
                </Link>
              ) : null}
              <p className="font-bold text-ink">
                {g.measureLabel}
                <span className="ltr ms-2 font-mono text-[11px] font-normal text-ink-faint">
                  {g.measureCode} v{g.scaleVersion}
                </span>
              </p>
              <p className="mt-0.5 flex flex-wrap gap-1 text-xs text-ink-muted">
                {g.limbCode ? <Badge>{label("limb", g.limbCode)}</Badge> : null}
                {g.contextCode ? <Badge>{label("gait", g.contextCode)}</Badge> : null}
                <span>{label("direction", g.direction)}</span>
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-x-5 gap-y-1 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-ink-muted">پایه</dt>
                <dd className="num font-semibold text-ink">{fmt(g.baselineValue, g.targetUnit)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">هدف</dt>
                <dd className="num font-semibold text-ink">{fmt(g.targetValue, g.targetUnit)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">آخرین اندازه</dt>
                <dd className="num font-semibold text-ink">
                  {g.latest ? (
                    <>
                      {fmt(g.latest.value, g.targetUnit)}
                      <span className="block text-[11px] font-normal text-ink-muted">{formatJalali(g.latest.measuredAt.toISOString().slice(0, 10))}</span>
                    </>
                  ) : (
                    <span className="font-normal text-ink-faint">داده موجود نیست</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">موعد</dt>
                <dd className="num font-semibold text-ink">{g.dueDate ? formatJalali(g.dueDate) : "—"}</dd>
              </div>
            </dl>
            <StatusBadge tone={TONE[g.status as keyof typeof TONE] ?? "neutral"}>
              {label("goalStatus", g.status)}
              {g.outcomeValue != null ? ` (${fmt(g.outcomeValue, g.targetUnit)})` : ""}
            </StatusBadge>
          </div>
          {canManage && g.status === "open" ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm font-semibold text-brand-600">تغییر یا بستن هدف</summary>
              <div className="mt-3 rounded-xl border border-line-soft p-4">
                <GoalUpdateForm goalId={g.id} status={g.status} />
              </div>
            </details>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
