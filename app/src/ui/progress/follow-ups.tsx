import Link from "next/link";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { StatusBadge } from "../components";
import { label } from "../labels";

export type FollowUp = {
  id: string;
  patientName: string;
  species: string;
  track: string;
  lastAssessed: string | null;
  dueDate: string;
  daysLate: number;
  goalProgress: number | null;
};

function dueBadge(daysLate: number) {
  if (daysLate > 0) return <StatusBadge tone="red">{`${toFaDigits(daysLate)} روز تأخیر`}</StatusBadge>;
  if (daysLate === 0) return <StatusBadge tone="amber">امروز</StatusBadge>;
  if (daysLate === -1) return <StatusBadge tone="blue">فردا</StatusBadge>;
  return <StatusBadge tone="blue">{`${toFaDigits(-daysLate)} روز دیگر`}</StatusBadge>;
}

/** «نیازمند پیگیری»: active episodes whose reassessment is due, latest first (prototype card). */
export function FollowUpList({ items }: { items: FollowUp[] }) {
  if (items.length === 0) return <p className="py-4 text-center text-sm text-ink-muted">ارزیابی مجددی در روزهای آینده سررسید نمی‌شود.</p>;
  return (
    <ul className="divide-y divide-line-soft">
      {items.map((f) => (
        <li key={f.id} className="py-4 first:pt-1">
          {/* Approved prototype «progress-card»: name · track, due tag, gradient bar, note. */}
          <div className="flex items-center justify-between gap-3">
            <Link href={`/episodes/${f.id}#progress`} className="min-w-0 truncate text-sm font-bold text-ink hover:text-brand-600">
              {f.patientName} · {label("track", f.track)}
            </Link>
            {dueBadge(f.daysLate)}
          </div>
          {f.goalProgress !== null ? (
            <div className="mt-3 flex items-center gap-2">
              <div
                role="meter"
                aria-label="میانگین پیشرفت اهداف"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={f.goalProgress}
                className="h-[7px] flex-1 overflow-hidden rounded-full bg-surface-sunk"
              >
                <div className="h-full rounded-full bg-[linear-gradient(90deg,#2e7fa0,#2bb39e)]" style={{ width: `${f.goalProgress}%` }} />
              </div>
              <span className="num w-24 text-xs text-ink-muted">{`${toFaDigits(f.goalProgress)}٪ مسیر اهداف`}</span>
            </div>
          ) : null}
          <p className="num mt-2 text-xs text-ink-muted">{f.lastAssessed ? `آخرین ارزیابی: ${formatJalali(f.lastAssessed)}` : "هنوز ارزیابی نهایی ندارد"}</p>
        </li>
      ))}
    </ul>
  );
}
