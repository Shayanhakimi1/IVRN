import { toFaDigits } from "@/shared/dates/jalali";
import { unitLabel } from "@/ui/labels";
import { Signed } from "@/ui/signed";

// «پیامد درمان»: a 100% bar per measure — improved / unchanged / worsened is a polarity, so the
// colors diverge from a gray midpoint (checked with the dataviz validator: CVD-separable; the gray is
// deliberately neutral). The counts are written beside the bar, so color is never the only cue.
const PARTS = [
  { key: "improved", label: "بهبود", color: "#17a779" },
  { key: "unchanged", label: "بدون تغییر", color: "#b8c2cf" },
  { key: "worsened", label: "بدتر", color: "#d9822b" },
] as const;

export type Outcome = {
  id: string;
  labelFa: string;
  unit: string | null;
  direction: string;
  cases: number;
  compared: number;
  single: number;
  improved: number;
  unchanged: number;
  worsened: number;
  neutral: number;
  medianChange: number | null;
};


function Bar({ o }: { o: Outcome }) {
  const judged = o.improved + o.unchanged + o.worsened;
  if (!judged) return <span className="text-xs text-ink-muted">{o.neutral ? "این معیار جهت بهبود ندارد" : "هنوز مقایسه‌ای نیست"}</span>;
  return (
    <div>
      <div className="flex h-2.5 w-full min-w-40 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {PARTS.map((p) =>
          o[p.key] ? <span key={p.key} title={`${p.label}: ${toFaDigits(o[p.key])}`} style={{ width: `${(o[p.key] * 100) / judged}%`, background: p.color }} className="first:rounded-s-full last:rounded-e-full" /> : null,
        )}
      </div>
      <p className="num mt-1 text-xs text-ink-soft">
        {PARTS.map((p) => `${p.label} ${toFaDigits(o[p.key])}`).join(" · ")}
        <span className="sr-only"> از {toFaDigits(judged)}</span>
      </p>
    </div>
  );
}

export function OutcomesTable({ items }: { items: Outcome[] }) {
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-4 text-xs text-ink-soft" aria-label="راهنمای رنگ">
        {PARTS.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: p.color }} />
            {p.label}
          </li>
        ))}
      </ul>
      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full min-w-160 text-right text-sm">
          <thead className="text-xs text-ink-muted">
            <tr className="border-y border-line-soft">
              <th scope="col" className="px-5 py-2 font-bold sm:px-6">معیار</th>
              <th scope="col" className="px-3 py-2 font-bold">کیس</th>
              <th scope="col" className="px-3 py-2 font-bold">اولین در برابر آخرین اندازه‌گیری</th>
              <th scope="col" className="px-5 py-2 font-bold sm:px-6">میانه‌ی تغییر</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {items.map((o) => (
              <tr key={o.id} className="align-top">
                <th scope="row" className="px-5 py-3 font-semibold text-ink sm:px-6">
                  {o.labelFa}
                  {o.single ? <span className="num block text-xs font-normal text-ink-muted">{toFaDigits(o.single)} مورد فقط یک اندازه‌گیری دارد</span> : null}
                </th>
                <td className="num px-3 py-3">{toFaDigits(o.cases)}</td>
                <td className="px-3 py-3">
                  <Bar o={o} />
                </td>
                <td className="num px-5 py-3 sm:px-6">
                  {o.medianChange === null ? (
                    "—"
                  ) : (
                    <>
                      <Signed value={o.medianChange} />
                      {o.unit && o.unit !== "score" ? ` ${unitLabel(o.unit)}` : ""}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
