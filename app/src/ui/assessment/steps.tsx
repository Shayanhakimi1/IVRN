import { toFaDigits } from "@/shared/dates/jalali";

const STEPS = ["بیمار و دوره", "مسیر ارزیابی", "اندازه‌گیری و اهداف", "بازبینی و ثبت"];

/**
 * Where the assessment stands (design «assessmentEditor»): patient and episode → clinical track
 * → measurements and goals → review and submit. Steps before `current` are done.
 */
export function AssessmentSteps({ current }: { current: 1 | 2 | 3 | 4 }) {
  return (
    <ol aria-label="مراحل ثبت ارزیابی" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {STEPS.map((s, i) => {
        const n = i + 1;
        const state = n < current ? "done" : n === current ? "current" : "next";
        return (
          <li
            key={s}
            aria-current={state === "current" ? "step" : undefined}
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm ${
              state === "next" ? "border-line-soft bg-surface-raised text-ink-faint" : "border-brand-200 bg-brand-50 text-brand-900"
            } ${state === "current" ? "font-bold ring-1 ring-brand-500" : ""}`}
          >
            <span
              aria-hidden
              className={`num grid size-6 shrink-0 place-items-center rounded-lg text-xs font-extrabold ${state === "next" ? "bg-surface-sunk text-ink-faint" : "bg-brand-600 text-white"}`}
            >
              {state === "done" ? "✓" : toFaDigits(n)}
            </span>
            {s}
            <span className="sr-only">{state === "done" ? "(انجام شد)" : state === "current" ? "(مرحله‌ی فعلی)" : ""}</span>
          </li>
        );
      })}
    </ol>
  );
}
