import Link from "next/link";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { Badge, StatusBadge } from "../components";
import { label } from "../labels";

export const SESSION_TONE = { scheduled: "blue", completed: "green", cancelled: "neutral", no_show: "red", legacy_unknown: "neutral" } as const;

type Row = {
  id: string;
  localDate: string;
  localStart: string;
  localEnd: string;
  therapistName: string;
  status: string;
  finalizedAt: Date | null;
  cancelReason: string | null;
  overlapOverrideReason: string | null;
  seriesId?: string | null;
};

/** Sessions of one episode, newest last; each row opens the session. */
export function SessionList({ sessions }: { sessions: Row[] }) {
  if (sessions.length === 0) return <p className="text-sm text-ink-muted">هنوز نوبتی برای این دوره ثبت نشده است.</p>;
  return (
    <ol className="divide-y divide-line-soft">
      {sessions.map((s, i) => (
        <li key={s.id}>
          <Link href={`/sessions/${s.id}`} className="-mx-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl px-2 py-3 transition-colors duration-150 hover:bg-brand-50/60">
            <span className="num w-8 text-center text-sm font-bold text-ink-faint">{toFaDigits(i + 1)}</span>
            <span className="num min-w-28 font-semibold text-ink">{formatJalali(s.localDate)}</span>
            <span className="num ltr text-sm text-ink-soft">{toFaDigits(`${s.localStart}–${s.localEnd}`)}</span>
            <span className="text-sm text-ink-muted">{s.therapistName}</span>
            <span className="ms-auto flex flex-wrap items-center gap-1.5">
              {s.seriesId ? <Badge tone="purple">سری</Badge> : null}
              {s.overlapOverrideReason ? <Badge tone="amber">تداخل تأییدشده</Badge> : null}
              {s.finalizedAt ? <Badge tone="blue">نهایی</Badge> : null}
              <StatusBadge tone={SESSION_TONE[s.status as keyof typeof SESSION_TONE] ?? "neutral"}>{label("sessionStatus", s.status)}</StatusBadge>
            </span>
            {s.cancelReason ? <span className="basis-full ps-12 text-xs text-ink-muted">دلیل: {s.cancelReason}</span> : null}
          </Link>
        </li>
      ))}
    </ol>
  );
}
