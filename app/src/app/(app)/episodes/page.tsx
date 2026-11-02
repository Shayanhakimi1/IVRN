import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listEpisodes } from "@/modules/episodes/service";
import { clinicalEvaluationEnabled } from "@/shared/config/features";
import { CLINICAL_TRACKS, EPISODE_STATUSES } from "@/shared/db/schema/codes";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { Card, EmptyState, Loading, PageHeader, PetAvatar, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { label, trackText } from "@/ui/labels";
import { sessionCount } from "@/ui/sessions/format";

export const metadata: Metadata = { title: "دوره‌های درمان" };

export default function EpisodesPage({ searchParams }: PageProps<"/episodes">) {
  return (
    <Suspense fallback={<Loading />}>
      <Episodes searchParams={searchParams} />
    </Suspense>
  );
}

const STATUS_TONE = { active: "green", paused: "amber", discharged: "neutral" } as const;

async function Episodes({ searchParams }: { searchParams: PageProps<"/episodes">["searchParams"] }) {
  const ctx = await requirePagePermission("episode.read");
  const sp = await searchParams;
  const pick = <T extends string>(v: unknown, allowed: readonly T[]) => (typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);
  const status = pick(sp.status, EPISODE_STATUSES);
  const track = pick(sp.track, CLINICAL_TRACKS);
  const cursor = typeof sp.cursor === "string" ? sp.cursor : undefined;
  const result = await listEpisodes(ctx, { status, track, cursor, limit: 25 });
  const evaluation = clinicalEvaluationEnabled();
  const href = (over: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ status, track, ...over })) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/episodes?${s}` : "/episodes";
  };

  return (
    <div>
      <PageHeader title="دوره‌های درمان" description="هر مراجعه برای یک مشکل بالینی مستقل، یک دوره‌ی درمان جداست. دوره‌ی جدید از پرونده‌ی بیمار ساخته می‌شود." />
      <Card className="p-0! sm:p-0!">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3 sm:px-5">
          <nav aria-label="وضعیت دوره" className="flex flex-wrap gap-1.5">
            {[undefined, ...EPISODE_STATUSES].map((st) => (
              <Link
                key={st ?? "all"}
                href={href({ status: st, cursor: undefined })}
                aria-current={st === status ? "page" : undefined}
                className="rounded-lg border border-line-soft px-3 py-1.5 text-sm text-ink-muted hover:text-ink aria-[current=page]:border-brand-200 aria-[current=page]:bg-brand-50 aria-[current=page]:font-bold aria-[current=page]:text-brand-600"
              >
                {st ? label("episodeStatus", st) : "همه"}
              </Link>
            ))}
          </nav>
          <form className="flex items-center gap-2">
            {status ? <input type="hidden" name="status" value={status} /> : null}
            <label htmlFor="track-filter" className="text-sm text-ink-muted">
              مسیر بالینی
            </label>
            <select id="track-filter" name="track" defaultValue={track ?? ""} className="rounded-lg border border-line-control bg-white px-2.5 py-1.5 text-sm">
              <option value="">همه مسیرها</option>
              {CLINICAL_TRACKS.map((t) => (
                <option key={t} value={t}>
                  {label("track", t)}
                </option>
              ))}
            </select>
            <button className="btn btn-secondary min-h-9 px-3 text-sm">اعمال</button>
          </form>
        </div>
        <div className="px-5 pb-5 sm:px-6">
          {result.items.length === 0 ? (
            <div className="pt-5">
              <EmptyState
                title={status || track ? "دوره‌ای با این فیلتر پیدا نشد" : "هنوز دوره‌ی درمانی ثبت نشده است"}
                action={
                  status || track ? (
                    <Link href="/episodes" className="btn btn-secondary">
                      پاک‌کردن فیلترها
                    </Link>
                  ) : null
                }
              >
                {status || track ? null : "دوره‌ی درمان از صفحه‌ی پذیرش یا پرونده‌ی بیمار ساخته می‌شود."}
              </EmptyState>
            </div>
          ) : (
            <Table head={["بیمار", "سرپرست", "مسیر بالینی", "تشخیص", "درمانگر / شعبه", "شروع", ...(evaluation ? ["آخرین ارزیابی"] : []), "جلسه", "وضعیت"]}>
              {result.items.map((e) => (
                <Tr key={e.id}>
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <PetAvatar species={e.speciesCode} />
                      <span className="min-w-36">
                        <Link href={`/episodes/${e.id}`} className="font-bold text-ink hover:text-brand-600">
                          {e.patientName}
                        </Link>
                        <span className="ltr num block whitespace-nowrap text-xs text-ink-faint">{e.patientCode}</span>
                      </span>
                    </span>
                  </Td>
                  <Td>
                    {e.ownerName ?? "—"}
                    <div className="ltr num text-xs text-ink-faint">{e.ownerMobile ? toFaDigits(e.ownerMobile) : ""}</div>
                  </Td>
                  <Td>
                    <StatusBadge tone="blue">{trackText(e)}</StatusBadge>
                  </Td>
                  <Td className="max-w-56 truncate">{e.diagnosisText}</Td>
                  <Td className="whitespace-nowrap">
                    {e.clinicianName ?? "—"}
                    <span className="block text-xs text-ink-faint">{e.facilityName}</span>
                  </Td>
                  <Td className="num whitespace-nowrap">{formatJalali(e.startDate)}</Td>
                  {evaluation ? (
                    <Td className="num whitespace-nowrap">{e.lastAssessed ? formatJalali(e.lastAssessed) : <span className="text-ink-faint">ندارد</span>}</Td>
                  ) : null}
                  <Td className="num whitespace-nowrap">
                    {e.sessionsPlanned ? (
                      <span title={`${toFaDigits(e.sessionsDone)} جلسه انجام‌شده از ${toFaDigits(e.sessionsPlanned)} نوبت`}>{sessionCount(e.sessionsDone, e.sessionsPlanned)}</span>
                    ) : (
                      <span className="text-ink-faint">بدون نوبت</span>
                    )}
                  </Td>
                  <Td>
                    <StatusBadge tone={STATUS_TONE[e.status as keyof typeof STATUS_TONE] ?? "neutral"}>{label("episodeStatus", e.status)}</StatusBadge>
                  </Td>
                </Tr>
              ))}
            </Table>
          )}
          {result.nextCursor ? (
            <div className="mt-5 text-center">
              <Link href={href({ cursor: result.nextCursor })} className="btn btn-secondary">
                نمایش موارد بیشتر
              </Link>
            </div>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
