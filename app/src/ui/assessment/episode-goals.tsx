import Link from "next/link";
import type { ProgressGoal } from "@/modules/progress/service";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { StatusBadge } from "@/ui/components";
import { GoalForm, type GoalMeasure } from "@/ui/goals/goal-forms";
import { label, unitLabel } from "@/ui/labels";

type Goal = ProgressGoal & { measure: string; decimals: number };

const num = (v: number | null, d: number) => (v === null ? "—" : toFaDigits(v.toLocaleString("en-US", { maximumFractionDigits: Math.max(0, d) })));

/**
 * «اهداف درمانی» inside the assessment (design step ۳ «اندازه‌گیری و اهداف»; requirements §6.1
 * `goals`): each goal with its measure, baseline, target, unit and direction of improvement. Goals
 * are defined on the episode, so adding or changing one goes there.
 */
export function EpisodeGoals({
  episodeId,
  goals,
  canManage,
  track,
  measures = [],
}: {
  episodeId: string;
  goals: Goal[];
  canManage: boolean;
  track?: string;
  measures?: GoalMeasure[];
}) {
  return (
    <section aria-labelledby="assessment-goals" className="rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="assessment-goals" className="text-[15px] font-extrabold text-ink">
            اهداف درمانی
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">هر هدف: معیار، مقدار پایه، مقدار هدف، واحد و جهت بهبود. مقدار این ارزیابی پس از نهایی‌سازی در پیشرفت هدف حساب می‌شود.</p>
        </div>
        {canManage ? (
          <Link href={`/episodes/${episodeId}#goals`} className="btn btn-secondary min-h-9 px-3 text-sm">
            تغییر یا تعیین‌تکلیف هدف
          </Link>
        ) : null}
      </div>
      {canManage && track && measures.length ? (
        <details className="mt-4 rounded-2xl bg-surface p-1 ring-1 ring-line-soft">
          <summary className="cursor-pointer rounded-xl px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-surface-sunk">＋ افزودن هدف</summary>
          <div className="px-3 pb-3 pt-2">
            <GoalForm episodeId={episodeId} track={track} measures={measures} />
          </div>
        </details>
      ) : null}
      {goals.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">برای این دوره هنوز هدفی ثبت نشده است. پیش از برنامه‌ی درمان، دست‌کم یک هدف قابل اندازه‌گیری لازم است.</p>
      ) : (
        <div className="-mx-5 mt-3 overflow-x-auto sm:-mx-6">
          <table className="w-full min-w-160 text-right text-sm">
            <thead className="text-xs text-ink-muted">
              <tr className="border-y border-line-soft">
                {["معیار", "مقدار پایه", "مقدار فعلی", "مقدار هدف", "واحد", "جهت بهبود", "موعد", "وضعیت"].map((h, i) => (
                  <th key={h} scope="col" className={`py-2 font-bold ${i === 0 ? "px-5 sm:px-6" : "px-3"}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {goals.map((g) => (
                <tr key={g.id}>
                  <th scope="row" className="px-5 py-2.5 font-semibold text-ink sm:px-6">
                    {g.measure}
                    {g.side || g.limb || g.context ? (
                      <span className="block text-xs font-normal text-ink-muted">
                        {[g.side ? label("side", g.side) : null, g.limb ? label("limb", g.limb) : null, g.context ? label("gait", g.context) : null].filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                  </th>
                  <td className="num px-3 py-2.5">{num(g.progress.baseline, g.decimals)}</td>
                  <td className="num px-3 py-2.5">{num(g.progress.latest, g.decimals)}</td>
                  <td className="num px-3 py-2.5 font-semibold">{num(g.target, g.decimals)}</td>
                  <td className="px-3 py-2.5 text-ink-muted">{unitLabel(g.unit) ?? "—"}</td>
                  <td className="px-3 py-2.5 text-ink-muted">{label("direction", g.direction)}</td>
                  <td className="num px-3 py-2.5 text-ink-muted">{g.dueDate ? formatJalali(g.dueDate) : "—"}</td>
                  <td className="px-3 py-2.5">
                    <StatusBadge tone={g.status === "achieved" ? "green" : g.progress.overdue ? "amber" : "blue"}>{label("goalStatus", g.status)}</StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
