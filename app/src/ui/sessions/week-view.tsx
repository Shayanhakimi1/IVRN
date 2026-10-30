import Link from "next/link";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { addDaysIso } from "@/shared/dates/zoned";
import { label } from "../labels";
import { assignLanes, BLOCK_TONE, endMinutes, minutes, WEEK_DAYS } from "./calendar";

export type WeekSession = {
  id: string;
  localDate: string;
  localStart: string;
  localEnd: string;
  status: string;
  patientName: string;
  therapistId: string;
  therapistName: string;
  primaryTrack: string;
};

const ROW_PX = 40;

function DayHead({ iso, today }: { iso: string; today: string }) {
  const isToday = iso === today;
  return (
    <span className="block leading-tight">
      <span className={`block text-sm ${isToday ? "font-extrabold text-brand-700" : "font-bold text-ink"}`}>{WEEK_DAYS[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 1) % 7]}</span>
      <span className={`num block text-xs ${isToday ? "text-brand-700" : "text-ink-muted"}`}>
        {formatJalali(iso)}
        {isToday ? " · امروز" : ""}
      </span>
    </span>
  );
}

/**
 * One therapist's week: the seven days side by side, hours down the side, each appointment in
 * its place. Cancelled sessions are left out of the grid (they are in the list below).
 */
export function WeekGrid({ weekStart, today, sessions, slotMinutes, canOpen }: { weekStart: string; today: string; sessions: WeekSession[]; slotMinutes: number; canOpen: boolean }) {
  const days = Array.from({ length: 7 }, (_, i) => addDaysIso(weekStart, i));
  const shown = sessions.filter((s) => s.status !== "cancelled");
  const startMin = Math.min(8 * 60, ...shown.map((s) => Math.floor(minutes(s.localStart) / 60) * 60));
  const endMin = Math.max(20 * 60, ...shown.map((s) => Math.ceil(endMinutes(s.localEnd) / 60) * 60));
  const rows = (endMin - startMin) / slotMinutes;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] table-fixed border-collapse text-right">
        <caption className="sr-only">برنامه‌ی هفتگی نوبت‌ها؛ ستون‌ها روزهای هفته و ردیف‌ها ساعت‌ها</caption>
        <thead>
          <tr>
            <th scope="col" className="w-16 border-b border-line-soft p-2 text-xs font-medium text-ink-muted">
              ساعت
            </th>
            {days.map((d) => (
              <th key={d} scope="col" className={`border-b border-s border-line-soft p-2 ${d === today ? "bg-brand-50/60" : ""}`}>
                <DayHead iso={d} today={today} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="p-0 align-top">
              {Array.from({ length: rows }, (_, i) => {
                const m = startMin + i * slotMinutes;
                return (
                  <div key={m} style={{ height: ROW_PX }} className="num px-2 pt-0.5 text-xs text-ink-faint">
                    {m % 60 === 0 ? toFaDigits(`${String(m / 60).padStart(2, "0")}:۰۰`) : ""}
                  </div>
                );
              })}
            </td>
            {days.map((d) => {
              const { placed, lanes } = assignLanes(shown.filter((s) => s.localDate === d));
              return (
                <td key={d} className={`relative border-s border-line-soft p-0 align-top ${d === today ? "bg-brand-50/30" : ""}`} style={{ height: rows * ROW_PX }}>
                  {Array.from({ length: rows }, (_, i) => (
                    <div
                      key={i}
                      aria-hidden
                      className={`absolute inset-x-0 border-t ${(startMin + i * slotMinutes) % 60 === 0 ? "border-line-soft" : "border-dashed border-line-soft/60"}`}
                      style={{ top: i * ROW_PX }}
                    />
                  ))}
                  {placed.map(({ item: s, lane }) => {
                    const top = ((minutes(s.localStart) - startMin) / slotMinutes) * ROW_PX;
                    const height = Math.max(((endMinutes(s.localEnd) - minutes(s.localStart)) / slotMinutes) * ROW_PX - 4, 30);
                    const style = { top: top + 2, height, insetInlineStart: `calc(${(lane / lanes) * 100}% + 3px)`, width: `calc(${100 / lanes}% - 6px)` };
                    const cls = `absolute overflow-hidden rounded-lg px-2 py-1 text-xs ring-1 ${BLOCK_TONE[s.status] ?? BLOCK_TONE.scheduled}`;
                    const body = (
                      <>
                        <span className="block truncate font-bold">{s.patientName}</span>
                        {/* Side-by-side lanes are narrow: the start time only (the range is in the tooltip). */}
                        <span className="num block truncate opacity-80">{toFaDigits(lanes > 1 ? s.localStart : `${s.localStart}–${s.localEnd}`)}</span>
                      </>
                    );
                    const title = `${s.patientName} · ${toFaDigits(`${s.localStart}–${s.localEnd}`)} · ${label("sessionStatus", s.status)}`;
                    return canOpen ? (
                      <Link key={s.id} href={`/sessions/${s.id}`} className={`${cls} hover:shadow-soft`} style={style} title={title}>
                        {body}
                      </Link>
                    ) : (
                      <div key={s.id} className={cls} style={style} title={title}>
                        {body}
                      </div>
                    );
                  })}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/**
 * The center's week: one row per therapist, one column per day, each appointment as a chip
 * (time and patient). For supervising the whole team at a glance.
 */
export function WeekMatrix({
  weekStart,
  today,
  sessions,
  therapists,
  canOpen,
  dayHref,
}: {
  weekStart: string;
  today: string;
  sessions: WeekSession[];
  therapists: { id: string; fullName: string }[];
  canOpen: boolean;
  /** Link to one therapist's week (or a day). */
  dayHref: (therapistId: string) => string;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDaysIso(weekStart, i));
  const active = sessions.filter((s) => s.status !== "cancelled");
  const rows = therapists.filter((t) => active.some((s) => s.therapistId === t.id));
  if (rows.length === 0) return <p className="py-8 text-center text-sm text-ink-muted">در این هفته نوبتی ثبت نشده است.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[60rem] table-fixed border-collapse text-right">
        <caption className="sr-only">برنامه‌ی هفتگی مرکز؛ ردیف‌ها درمانگران و ستون‌ها روزهای هفته</caption>
        <thead>
          <tr>
            <th scope="col" className="w-40 border-b border-line-soft p-2 text-xs font-medium text-ink-muted">
              درمانگر
            </th>
            {days.map((d) => (
              <th key={d} scope="col" className={`border-b border-s border-line-soft p-2 ${d === today ? "bg-brand-50/60" : ""}`}>
                <DayHead iso={d} today={today} />
              </th>
            ))}
            <th scope="col" className="w-16 border-b border-s border-line-soft p-2 text-xs font-medium text-ink-muted">
              جمع
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const mine = active.filter((s) => s.therapistId === t.id);
            return (
              <tr key={t.id} className="align-top">
                <th scope="row" className="border-b border-line-soft p-2 text-sm font-bold text-ink">
                  <Link href={dayHref(t.id)} className="hover:text-brand-700 hover:underline">
                    {t.fullName}
                  </Link>
                </th>
                {days.map((d) => {
                  const list = mine.filter((s) => s.localDate === d).sort((a, b) => minutes(a.localStart) - minutes(b.localStart));
                  return (
                    <td key={d} className={`border-b border-s border-line-soft p-1.5 ${d === today ? "bg-brand-50/30" : ""}`}>
                      <ul className="space-y-1">
                        {list.map((s) => {
                          const chip = (
                            <>
                              <span className="num font-bold">{toFaDigits(s.localStart)}</span> <span className="truncate">{s.patientName}</span>
                            </>
                          );
                          const cls = `block truncate rounded-md px-1.5 py-1 text-xs ring-1 ${BLOCK_TONE[s.status] ?? BLOCK_TONE.scheduled}`;
                          const title = `${s.patientName} · ${toFaDigits(`${s.localStart}–${s.localEnd}`)} · ${label("sessionStatus", s.status)}`;
                          return (
                            <li key={s.id}>
                              {canOpen ? (
                                <Link href={`/sessions/${s.id}`} className={`${cls} hover:shadow-soft`} title={title}>
                                  {chip}
                                </Link>
                              ) : (
                                <span className={cls} title={title}>
                                  {chip}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </td>
                  );
                })}
                <td className="num border-b border-s border-line-soft p-2 text-center text-sm font-bold text-ink">{toFaDigits(mine.length)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
