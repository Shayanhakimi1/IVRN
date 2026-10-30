import type { AnswerView } from "@/modules/assessments/service";
import type { SnapshotField, TemplateSnapshot } from "@/shared/db/schema/assessments";
import { formatDateTimeFa, formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { Badge } from "@/ui/components";
import { label } from "@/ui/labels";

const instancesOf = (f: SnapshotField) => (f.repeatPer === "limb" ? ["LF", "RF", "LH", "RH"] : f.repeatPer === "gait_context" ? ["stance", "walk", "trot"] : [""]);
const instanceLabel = (f: SnapshotField, inst: string) => (f.repeatPer === "limb" ? label("limb", inst) : f.repeatPer === "gait_context" ? label("gait", inst) : "");

/** Human-readable value: option labels, units, Jalali dates; "no value" says why. */
export function AnswerText({ f, a }: { f: SnapshotField; a: Pick<AnswerView, "value" | "missingReason"> | undefined | null }) {
  if (!a) return <span className="text-ink-faint">ثبت نشده</span>;
  if (a.missingReason) return <Badge tone="amber">{label("missing", a.missingReason)}</Badge>;
  const v = a.value;
  if (v === undefined || v === null) return <span className="text-ink-faint">ثبت نشده</span>;
  const unit = f.measure ? f.measure.unit : f.unit;
  if (f.type === "measurement" && f.measure?.dataType !== "numeric") {
    const o = f.measure?.options.find((x) => x.code === String(v));
    return <span className="ltr inline-block text-start">{o?.labelFa ?? String(v)}</span>;
  }
  if (typeof v === "number") {
    // Persian digits and decimal separator (۲۴٫۵), unit after a real space.
    return (
      <span className="num">
        {v.toLocaleString("fa-IR", { maximumFractionDigits: 4 })}
        {unit && unit !== "score" ? <span className="text-xs text-ink-muted">{` ${unit}`}</span> : null}
      </span>
    );
  }
  if (typeof v === "boolean") return <>{v ? "بله" : "خیر"}</>;
  if (Array.isArray(v)) return <>{v.map((c) => f.options.find((o) => o.code === c)?.labelFa ?? c).join("، ")}</>;
  if (f.type === "single_select") return <>{f.options.find((o) => o.code === v)?.labelFa ?? v}</>;
  if (f.type === "date") return <span className="num">{formatJalali(String(v))}</span>;
  if (f.type === "time") return <span className="num ltr">{toFaDigits(String(v))}</span>;
  return <span className="whitespace-pre-line">{String(v)}</span>;
}

export function AssessmentView({ snapshot, answers }: { snapshot: TemplateSnapshot; answers: AnswerView[] }) {
  const find = (f: SnapshotField, inst: string) => answers.find((a) => a.fieldId === f.id && a.instanceKey === inst);
  return (
    <div className="space-y-5">
      {snapshot.sections.map((s) => {
        const fields = snapshot.fields.filter((f) => f.section === s.key && instancesOf(f).some((i) => find(f, i)));
        if (fields.length === 0) return null;
        return (
          <section key={s.key} className="rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6">
            <h2 className="mb-4 text-[15px] font-extrabold text-ink">{s.labelFa}</h2>
            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {fields.map((f) => (
                <div key={f.id} className={f.repeatPer !== "none" || f.type === "text" ? "sm:col-span-2" : ""}>
                  <dt className="flex flex-wrap items-baseline gap-x-2 text-xs text-ink-muted">
                    <span>{f.labelFa}</span>
                    {f.measure ? (
                      <span className="ltr font-mono text-[11px] text-ink-faint">
                        {f.measure.code} v{f.measure.scaleVersion}
                      </span>
                    ) : null}
                  </dt>
                  {f.repeatPer === "none" ? (
                    <dd className="mt-0.5 text-[15px] text-ink">
                      <AnswerText f={f} a={find(f, "")} />
                      {find(f, "")?.fromAmendment ? <Badge tone="purple">اصلاح‌شده</Badge> : null}
                    </dd>
                  ) : (
                    <dd className="mt-1 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {instancesOf(f).map((inst) => (
                        <div key={inst} className="rounded-lg border border-line-soft px-3 py-2 text-sm">
                          <span className="block text-xs text-ink-muted">{instanceLabel(f, inst)}</span>
                          <AnswerText f={f} a={find(f, inst)} />
                        </div>
                      ))}
                    </dd>
                  )}
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}

type Amendment = {
  id: string;
  reason: string;
  amendedAt: Date;
  amendedBy: string;
  changes: { fieldId: string; instanceKey: string; before: AnswerView | null; after: AnswerView }[];
};

export function AmendmentHistory({ snapshot, amendments }: { snapshot: TemplateSnapshot; amendments: Amendment[] }) {
  if (amendments.length === 0) return <p className="text-sm text-ink-muted">این ارزیابی اصلاحیه‌ای ندارد.</p>;
  return (
    <ol className="space-y-4">
      {amendments.map((am) => (
        <li key={am.id} className="rounded-xl border border-line-soft p-4">
          <p className="text-sm font-bold text-ink">{am.reason}</p>
          <p className="num mt-0.5 text-xs text-ink-muted">
            {am.amendedBy} · {formatDateTimeFa(am.amendedAt)}
          </p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {am.changes.map((ch) => {
              const f = snapshot.fields.find((x) => x.id === ch.fieldId);
              if (!f) return null;
              return (
                <li key={`${ch.fieldId}-${ch.instanceKey}`} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-ink-muted">
                    {f.labelFa}
                    {ch.instanceKey ? ` (${instanceLabel(f, ch.instanceKey)})` : ""}:
                  </span>
                  <span className="text-ink-faint line-through decoration-ink-faint/60">
                    <AnswerText f={f} a={ch.before} />
                  </span>
                  <span aria-hidden className="text-ink-faint">
                    ←
                  </span>
                  <span className="font-semibold text-ink">
                    <AnswerText f={f} a={ch.after} />
                  </span>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}
