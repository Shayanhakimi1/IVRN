import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { getSessionActivity, listSessions, listTherapists } from "@/modules/sessions/service";
import { formatJalali, todayIso, toFaDigits } from "@/shared/dates/jalali";
import { addDaysIso } from "@/shared/dates/zoned";
import { requireUser } from "@/shared/http/guard";
import { SectionBanner } from "@/ui/banners";
import { Card, EmptyState, KpiCard, Loading, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { CheckCircleIcon, ChevronIcon, ClipboardIcon, ClockIcon, HistoryIcon } from "@/ui/icons";
import { assignLanes, BLOCK_TONE, endMinutes, minutes, weekdayOf } from "@/ui/sessions/calendar";
import { WeekGrid, WeekMatrix } from "@/ui/sessions/week-view";
import { label } from "@/ui/labels";
import { CancelSessionForm } from "@/ui/sessions/session-forms";
import { SESSION_TONE } from "@/ui/sessions/session-list";

export const metadata: Metadata = { title: "جلسات درمان" };

export default function SessionsPage({ searchParams }: PageProps<"/sessions">) {
  return (
    <Suspense fallback={<Loading />}>
      <Schedule searchParams={searchParams} />
    </Suspense>
  );
}

const ROW_PX = 44;

/** Saturday of the Persian week that contains the date. */
const weekStartOf = (iso: string) => addDaysIso(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 1) % 7));

async function Schedule({ searchParams }: { searchParams: PageProps<"/sessions">["searchParams"] }) {
  const ctx = await requireUser();
  if (!can(ctx, "session.schedule") && !can(ctx, "episode.read")) redirect("/dashboard");
  const sp = await searchParams;
  const today = todayIso();
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const view = sp.view === "day" ? "day" : "week";
  // A therapist starts on their own schedule; the center sees everyone («all»).
  const ownSchedule = ctx.roleCode === "clinician" || ctx.roleCode === "assistant";
  const therapistParam = typeof sp.therapist === "string" ? sp.therapist : undefined;
  const therapistId = therapistParam && /^[0-9a-f-]{36}$/.test(therapistParam) ? therapistParam : therapistParam === "all" || !ownSchedule ? undefined : ctx.userId;
  const weekStart = weekStartOf(date);
  const canOpen = can(ctx, "episode.read");
  const canManage = can(ctx, "session.schedule");
  // «جلسات اخیر»: the last 7 or 30 days, or every session still waiting for its record.
  const recent = sp.recent === "30" ? "30" : sp.recent === "pending" ? "pending" : undefined;
  const [{ sessions, slotMinutes }, therapists, activity] = await Promise.all([
    listSessions(ctx, view === "week" ? { date: weekStart, days: 7, therapistId } : { date, therapistId }),
    listTherapists(ctx),
    canOpen ? getSessionActivity(ctx, { therapistId, days: recent === "30" ? 30 : 7, pending: recent === "pending" }) : Promise.resolve(null),
  ]);

  const active = sessions.filter((s) => s.status !== "cancelled");
  const columns = therapists.filter((t) => (therapistId ? t.id === therapistId : sessions.some((s) => s.therapistId === t.id)));
  const startMin = Math.min(8 * 60, ...sessions.map((s) => Math.floor(minutes(s.localStart) / 60) * 60));
  const endMin = Math.max(20 * 60, ...sessions.map((s) => Math.ceil(endMinutes(s.localEnd) / 60) * 60));
  const rows = (endMin - startMin) / slotMinutes;
  const href = (over: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const all = { view, date, therapist: therapistId ?? (ownSchedule ? "all" : undefined), recent, ...over };
    for (const [k, v] of Object.entries(all)) if (v) q.set(k, v);
    return `/sessions?${q}`;
  };
  const step = view === "week" ? 7 : 1;
  const who = therapistId ? (therapists.find((t) => t.id === therapistId)?.fullName ?? "") : "همه‌ی درمانگران";
  const description =
    view === "week"
      ? `هفته‌ی ${formatJalali(weekStart)} تا ${formatJalali(addDaysIso(weekStart, 6))} · ${who} · ${toFaDigits(active.length)} نوبت`
      : `${weekdayOf(date)} ${formatJalali(date)}${date === today ? " (امروز)" : ""} · ${who} · ${toFaDigits(active.length)} نوبت`;

  return (
    <div className="space-y-6">
      <SectionBanner
        title="جلسات درمان"
        description={description}
        icon={<ClockIcon className="size-6" />}
        actions={
          <nav aria-label={view === "week" ? "هفته" : "روز"} className="flex items-center gap-1">
            <Link href={href({ date: addDaysIso(date, -step) })} className="btn btn-secondary min-h-10 px-3" aria-label={view === "week" ? "هفته‌ی قبل" : "روز قبل"}>
              <ChevronIcon className="size-4 rotate-180" />
            </Link>
            <Link href={href({ date: today })} className="btn btn-secondary min-h-10">
              {view === "week" ? "این هفته" : "امروز"}
            </Link>
            <Link href={href({ date: addDaysIso(date, step) })} className="btn btn-secondary min-h-10 px-3" aria-label={view === "week" ? "هفته‌ی بعد" : "روز بعد"}>
              <ChevronIcon className="size-4" />
            </Link>
          </nav>
        }
      />

      {/* One filter row above everything it scopes. */}
      <div className="flex flex-wrap items-end gap-3">
        <nav aria-label="نما" className="flex gap-1 rounded-xl bg-surface-raised p-1 shadow-soft">
          {(["week", "day"] as const).map((v) => (
            <Link
              key={v}
              href={href({ view: v })}
              aria-current={v === view ? "page" : undefined}
              className="rounded-lg px-4 py-2 text-sm text-ink-muted hover:text-ink aria-[current=page]:bg-brand-50 aria-[current=page]:font-bold aria-[current=page]:text-brand-700"
            >
              {v === "week" ? "هفته" : "روز"}
            </Link>
          ))}
        </nav>
        <form className="flex flex-wrap items-end gap-2" role="search">
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="view" value={view} />
          {recent ? <input type="hidden" name="recent" value={recent} /> : null}
          <label className="text-sm">
            <span className="mb-1 block text-ink-soft">درمانگر</span>
            <select name="therapist" defaultValue={therapistId ?? "all"} className="cursor-pointer rounded-[10px] border border-line-control bg-white px-3 py-2.5 text-[15px]">
              <option value="all">همه درمانگران</option>
              {therapists.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-secondary">نمایش</button>
        </form>
      </div>

      {activity ? <ActivityIndicators activity={activity} today={today} href={href} /> : null}

      {view === "week" ? (
        <Card className="p-0! sm:p-0!">
          {therapistId ? (
            <WeekGrid weekStart={weekStart} today={today} sessions={sessions} slotMinutes={slotMinutes} canOpen={canOpen} />
          ) : (
            <WeekMatrix
              weekStart={weekStart}
              today={today}
              sessions={sessions}
              therapists={therapists}
              canOpen={canOpen}
              dayHref={(id) => href({ therapist: id })}
            />
          )}
        </Card>
      ) : null}

      {view === "week" ? null : sessions.length === 0 ? (
        <EmptyState title="برای این روز نوبتی ثبت نشده است">نوبت‌ها از صفحه‌ی هر دوره‌ی درمان ثبت می‌شوند.</EmptyState>
      ) : (
        <>
          {/* Day timeline: one column per therapist (desktop). */}
          <Card className="hidden overflow-x-auto md:block">
            <div className="flex min-w-fit">
              <div className="w-14 shrink-0" aria-hidden>
                <div className="h-10" />
                {Array.from({ length: rows }, (_, i) => {
                  const m = startMin + i * slotMinutes;
                  return (
                    <div key={m} style={{ height: ROW_PX }} className="num -translate-y-2 text-xs text-ink-faint">
                      {m % 60 === 0 ? toFaDigits(`${String(m / 60).padStart(2, "0")}:۰۰`) : ""}
                    </div>
                  );
                })}
              </div>
              {columns.map((t) => (
                <div key={t.id} className="min-w-44 flex-1 border-s border-line-soft">
                  <div className="sticky top-0 h-10 truncate px-2 text-center text-sm font-semibold text-ink">{t.fullName}</div>
                  <div className="relative" style={{ height: rows * ROW_PX }}>
                    {Array.from({ length: rows }, (_, i) => (
                      <div key={i} aria-hidden className={`absolute inset-x-0 border-t ${(startMin + i * slotMinutes) % 60 === 0 ? "border-line-soft" : "border-dashed border-line-soft/60"}`} style={{ top: i * ROW_PX }} />
                    ))}
                    {(() => {
                      const { placed, lanes } = assignLanes(sessions.filter((s) => s.therapistId === t.id && s.status !== "cancelled"));
                      return placed.map(({ item: s, lane }) => {
                        const top = ((minutes(s.localStart) - startMin) / slotMinutes) * ROW_PX;
                        const end = endMinutes(s.localEnd);
                        const height = Math.max(((end - minutes(s.localStart)) / slotMinutes) * ROW_PX - 4, 28);
                        const position = { top: top + 2, height, insetInlineStart: `calc(${(lane / lanes) * 100}% + 4px)`, width: `calc(${100 / lanes}% - 8px)` };
                        const body = (
                          <>
                            <span className="block truncate font-semibold">{s.patientName}</span>
                            <span className="num block text-xs opacity-80">{toFaDigits(`${s.localStart}–${s.localEnd}`)} · {label("track", s.primaryTrack)}</span>
                          </>
                        );
                        const cls = `absolute overflow-hidden rounded-xl px-2.5 py-1.5 text-sm ring-1 transition-shadow duration-150 ${BLOCK_TONE[s.status] ?? BLOCK_TONE.scheduled}`;
                        return canOpen ? (
                          <Link key={s.id} href={`/sessions/${s.id}`} className={`${cls} hover:shadow-soft`} style={position} title={label("sessionStatus", s.status)}>
                            {body}
                          </Link>
                        ) : (
                          <div key={s.id} className={cls} style={position} title={label("sessionStatus", s.status)}>
                            {body}
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Agenda list (all screens below md, and for quick actions). */}
          <Card title="فهرست نوبت‌ها" className="md:mt-0">
            <ul className="divide-y divide-line-soft">
              {sessions.map((s) => (
                <li key={s.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="num ltr w-28 whitespace-nowrap font-semibold text-ink">{toFaDigits(`${s.localStart}–${s.localEnd}`)}</span>
                    {canOpen ? (
                      <Link href={`/sessions/${s.id}`} className="font-semibold text-brand-700 hover:underline">
                        {s.patientName}
                      </Link>
                    ) : (
                      <span className="font-semibold text-ink">{s.patientName}</span>
                    )}
                    <span className="text-sm text-ink-muted">
                      {s.therapistName} · {s.facilityName}
                    </span>
                    <span className="ms-auto">
                      <StatusBadge tone={SESSION_TONE[s.status as keyof typeof SESSION_TONE] ?? "neutral"}>{label("sessionStatus", s.status)}</StatusBadge>
                    </span>
                  </div>
                  {canManage && s.status === "scheduled" ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-sm font-semibold text-ink-muted hover:text-ink">لغو یا عدم مراجعه</summary>
                      <div className="mt-2 max-w-xl">
                        <CancelSessionForm sessionId={s.id} canNoShow={s.scheduledStart <= new Date()} />
                      </div>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      {activity ? <RecentSessions activity={activity} recent={recent} href={href} /> : null}
    </div>
  );
}

type Activity = Awaited<ReturnType<typeof getSessionActivity>>;
type Href = (over: Record<string, string | undefined>) => string;

/** The page's indicators, scoped to the chosen therapist (or everyone) and the recent window. */
function ActivityIndicators({ activity, today, href }: { activity: Activity; today: string; href: Href }) {
  const i = activity.indicators;
  const days = `${toFaDigits(activity.days)} روز اخیر`;
  const tolerance = i.toleranceRecorded ? Math.round((i.toleranceGood * 100) / i.toleranceRecorded) : null;
  return (
    <section aria-label="شاخص‌های جلسات" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <KpiCard
        label="جلسات امروز"
        value={i.today}
        hint={`${toFaDigits(i.todayDone)} انجام‌شده`}
        icon={<ClockIcon className="size-4.5" />}
        tone="blue"
        href={href({ view: "day", date: today })}
      />
      <KpiCard
        label="در انتظار ثبت گزارش"
        value={i.awaitingRecord + i.awaitingFinalize}
        hint={`${toFaDigits(i.awaitingRecord)} ثبت‌نشده · ${toFaDigits(i.awaitingFinalize)} نهایی‌نشده`}
        icon={<ClipboardIcon className="size-4.5" />}
        tone="amber"
        href={`${href({ recent: "pending" })}#recent`}
      />
      <KpiCard
        label="تحمل خوب ثبت‌شده"
        value={tolerance === null ? "—" : `${toFaDigits(tolerance)}٪`}
        hint={i.toleranceRecorded ? `از ${toFaDigits(i.toleranceRecorded)} جلسه با تحمل ثبت‌شده · ${days}` : `تحملی ثبت نشده · ${days}`}
        icon={<CheckCircleIcon className="size-4.5" />}
      />
      <KpiCard
        label="جلسات لغوشده"
        value={i.cancelled + i.noShow}
        hint={`${toFaDigits(i.cancelled)} لغو · ${toFaDigits(i.noShow)} عدم مراجعه · ${days}`}
        icon={<HistoryIcon className="size-4.5" />}
        tone="purple"
      />
    </section>
  );
}

/** Where a session stands in its documentation (prototype «وضعیت ثبت»). */
function recordState(s: { status: string; finalizedAt: Date | null; scheduledEnd: Date }): { tone: "green" | "amber" | "blue" | "red" | "neutral"; text: string } {
  if (s.status === "completed") return s.finalizedAt ? { tone: "green", text: "تکمیل" } : { tone: "amber", text: "نیازمند نهایی‌سازی" };
  if (s.status === "scheduled") return s.scheduledEnd > new Date() ? { tone: "blue", text: "در جریان" } : { tone: "amber", text: "نیازمند ثبت" };
  return { tone: SESSION_TONE[s.status as keyof typeof SESSION_TONE] ?? "neutral", text: label("sessionStatus", s.status) };
}

function RecentSessions({ activity, recent, href }: { activity: Activity; recent: string | undefined; href: Href }) {
  const pending = recent === "pending";
  const tabs = [
    { key: undefined, text: "۷ روز اخیر" },
    { key: "30", text: "۳۰ روز اخیر" },
    { key: "pending", text: "در انتظار ثبت" },
  ];
  return (
    <Card
      id="recent"
      title={pending ? "جلسات در انتظار ثبت گزارش" : "جلسات اخیر"}
      description={
        pending
          ? "نوبت‌های گذشته‌ای که هنوز «انجام‌شده» ثبت نشده‌اند و جلسه‌های انجام‌شده‌ای که نهایی نشده‌اند، در هر تاریخی."
          : "جلسه‌های گذشته‌ی این بازه با خدمات، تحمل جلسه و وضعیت ثبت؛ تازه‌ترین بالا."
      }
      actions={
        <nav aria-label="بازه‌ی جلسات اخیر" className="flex gap-1 rounded-xl bg-surface p-1 ring-1 ring-line-soft">
          {tabs.map((t) => (
            <Link
              key={t.text}
              href={`${href({ recent: t.key })}#recent`}
              aria-current={t.key === recent ? "page" : undefined}
              className="rounded-lg px-3 py-1.5 text-sm text-ink-muted hover:text-ink aria-[current=page]:bg-white aria-[current=page]:font-bold aria-[current=page]:text-brand-700 aria-[current=page]:shadow-soft"
            >
              {t.text}
            </Link>
          ))}
        </nav>
      }
    >
      {activity.recent.length === 0 ? (
        <p className="text-sm text-ink-muted">{pending ? "جلسه‌ای در انتظار ثبت نیست." : "در این بازه جلسه‌ای نبوده است."}</p>
      ) : (
        <Table head={["بیمار", "تاریخ", "درمانگر", "خدمات", "تحمل جلسه", "وضعیت ثبت"]}>
          {activity.recent.map((s) => {
            const state = recordState(s);
            return (
              <Tr key={s.id}>
                <Td>
                  <Link href={`/sessions/${s.id}`} className="font-bold text-ink hover:text-brand-600">
                    {s.patientName}
                  </Link>
                  <span className="ltr num block whitespace-nowrap text-xs text-ink-faint">{s.patientCode}</span>
                </Td>
                <Td className="num whitespace-nowrap">
                  {formatJalali(s.localDate)}
                  <span className="block text-xs text-ink-muted">{toFaDigits(s.localStart)}</span>
                </Td>
                <Td className="whitespace-nowrap">{s.therapistName}</Td>
                <Td className="max-w-64">{s.services.length ? s.services.join("، ") : <span className="text-ink-faint">ثبت نشده</span>}</Td>
                <Td className="whitespace-nowrap">{s.toleranceCode ? label("tolerance", s.toleranceCode) : <span className="text-ink-faint">—</span>}</Td>
                <Td>
                  <StatusBadge tone={state.tone}>{state.text}</StatusBadge>
                </Td>
              </Tr>
            );
          })}
        </Table>
      )}
      {activity.recent.length === 60 ? <p className="mt-3 text-xs text-ink-muted">فقط ۶۰ مورد تازه‌تر نمایش داده می‌شود.</p> : null}
    </Card>
  );
}
