import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { listEpisodes } from "@/modules/episodes/service";
import { getPatient } from "@/modules/patients/service";
import { listEpisodeSessions } from "@/modules/sessions/service";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requirePagePermission } from "@/shared/http/guard";
import { NoticeBanner } from "@/ui/banners";
import { Badge, ButtonLink, Card, EmptyState, Loading, PageHeader, PetAvatar, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { CalendarIcon, PlusIcon } from "@/ui/icons";
import { ageText, label, trackText } from "@/ui/labels";
import { SESSION_TONE } from "@/ui/sessions/session-list";
import { DeleteRecordForm } from "@/ui/delete-record";
import { deletePatientAction } from "@/app/actions/clinical";

export const metadata: Metadata = { title: "پرونده بیمار" };

export default function PatientPage({ params, searchParams }: PageProps<"/patients/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Patient params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const EPISODE_TONE = { active: "green", paused: "amber", discharged: "neutral" } as const;
const TABS = [
  { key: "summary", text: "خلاصه" },
  { key: "episodes", text: "دوره‌های درمان" },
  { key: "sessions", text: "جلسات" },
  { key: "owners", text: "سرپرستان" },
] as const;

async function Patient({
  params,
  searchParams,
}: {
  params: PageProps<"/patients/[id]">["params"];
  searchParams: PageProps<"/patients/[id]">["searchParams"];
}) {
  const ctx = await requirePagePermission("patient.read");
  const { id } = await params;
  const sp = await searchParams;
  const patient = await getPatient(ctx, id).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR")) notFound();
    throw e;
  });
  const clinical = can(ctx, "episode.read");
  const showOwners = can(ctx, "owner.read");
  const tabs = TABS.filter((t) => (t.key === "episodes" || t.key === "sessions" ? clinical : t.key === "owners" ? showOwners : true));
  const tab = tabs.find((t) => t.key === sp.tab)?.key ?? "summary";

  const episodes = clinical ? (await listEpisodes(ctx, { patientId: id, limit: 100 })).items : [];
  const sessions =
    clinical && (tab === "sessions" || tab === "summary")
      ? (await Promise.all(episodes.map((e) => listEpisodeSessions(ctx, e.id)))).flat().sort((a, b) => +b.scheduledStart - +a.scheduledStart)
      : [];
  const activeEpisode = episodes.find((e) => e.status === "active") ?? episodes.find((e) => e.status === "paused");
  const species = patient.speciesCode === "other" ? patient.speciesOther : label("species", patient.speciesCode);
  const primary = patient.owners.find((o) => o.isPrimary) ?? patient.owners[0];
  const status = !clinical
    ? null
    : episodes.some((e) => e.status === "active")
      ? (["درمان فعال", "green"] as const)
      : episodes.some((e) => e.status === "paused")
        ? (["دوره متوقف", "amber"] as const)
        : (["بدون دوره فعال", "neutral"] as const);
  const age =
    [
      patient.birthDatePrecision === "unknown" ? null : `${formatJalali(patient.birthDate)}${patient.birthDatePrecision === "estimated" ? " (تخمینی)" : ""}`,
      ageText(patient.ageText),
    ]
      .filter(Boolean)
      .join(" · ") || "نامعلوم";

  return (
    <div className="space-y-5">
      <PageHeader
        title="پرونده بیمار"
        description="مشخصات پایدار حیوان و تاریخچه‌ی دوره‌های درمان در یک نما"
        crumbs={[{ href: "/patients", text: "پرونده بیماران" }]}
        actions={
          <>
            {can(ctx, "episode.manage") ? (
              <ButtonLink href={`/patients/${id}/episodes/new`} icon={<PlusIcon className="size-4" />}>
                دوره درمان جدید
              </ButtonLink>
            ) : null}
            {can(ctx, "session.schedule") && !clinical ? (
              // Reception books from a page without the clinical record.
              <ButtonLink href={`/patients/${id}/book`} icon={<CalendarIcon className="size-4" />}>
                نوبت دهی
              </ButtonLink>
            ) : null}
            {can(ctx, "patient.write") ? (
              <ButtonLink href={`/patients/${id}/edit`} variant="secondary">
                ویرایش اطلاعات پایه
              </ButtonLink>
            ) : null}
          </>
        }
      />

      {sp.deleted === "episode" ? (
        <NoticeBanner tone="success" title="دوره درمان حذف شد">
          دوره با جلسه‌هایش از فهرست‌ها و گزارش‌ها حذف شد و حذف با نام شما در ممیزی ثبت شد.
        </NoticeBanner>
      ) : null}

      {sp.saved === "1" ? (
        <NoticeBanner tone="success" title="تغییرات پرونده ذخیره شد">
          ویرایش با نام شما در ممیزی ثبت شد.
        </NoticeBanner>
      ) : null}

      <section className="rounded-[15px] border border-line-soft bg-surface-raised shadow-soft">
        <div className="flex flex-wrap items-center gap-4 p-5">
          <PetAvatar species={patient.speciesCode} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold text-ink">{patient.name}</h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              <span className="ltr num">{patient.localPatientCode}</span> · {species}
              {patient.breed ? ` · ${patient.breed}` : ""} · {label("sex", patient.sexCode)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {status ? <StatusBadge tone={status[1]}>{status[0]}</StatusBadge> : null}
              {activeEpisode ? <StatusBadge tone="blue">{trackText(activeEpisode)}</StatusBadge> : null}
            </div>
          </div>
          {activeEpisode ? (
            <div className="flex flex-wrap gap-2">
              <ButtonLink href={`/episodes/${activeEpisode.id}`} variant="secondary">
                دوره جاری
              </ButtonLink>
              {can(ctx, "session.schedule") && activeEpisode.status === "active" ? (
                <ButtonLink href={`/episodes/${activeEpisode.id}#booking`}>نوبت دهی</ButtonLink>
              ) : null}
            </div>
          ) : null}
        </div>
        <dl className="grid grid-cols-2 gap-2.5 px-5 pb-5 lg:grid-cols-4">
          {[
            ["سرپرست اصلی", showOwners ? (primary?.fullName ?? "—") : "بدون دسترسی"],
            ["شماره همراه", showOwners && primary ? <span className="ltr num">{toFaDigits(primary.mobile)}</span> : "—"],
            ["تاریخ تولد / سن", age],
            ["عقیم شده", label("neuter", patient.neuterStatus)],
          ].map(([k, v]) => (
            <div key={String(k)} className="rounded-[10px] border border-line-soft bg-[#f8fafc] p-3">
              <dt className="text-xs text-ink-muted">{k}</dt>
              <dd className="mt-0.5 text-sm font-bold text-ink-soft">{v}</dd>
            </div>
          ))}
        </dl>
        {tabs.length > 1 ? (
          <nav aria-label="بخش‌های پرونده" className="flex gap-1 overflow-x-auto border-t border-line-soft px-3">
            {tabs.map((t) => (
              <Link
                key={t.key}
                href={t.key === "summary" ? `/patients/${id}` : `/patients/${id}?tab=${t.key}`}
                aria-current={t.key === tab ? "page" : undefined}
                className="tab-link"
                scroll={false}
              >
                {t.text}
              </Link>
            ))}
          </nav>
        ) : null}
      </section>

      {tab === "summary" ? (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.8fr)]">
          <Card title="دوره درمان جاری">
            {activeEpisode ? (
              <>
                <p className="text-sm text-ink-soft">{activeEpisode.diagnosisText}</p>
                <dl className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-[11px] border border-line-soft p-3">
                    <dt className="text-xs text-ink-muted">جلسات انجام‌شده</dt>
                    <dd className="num mt-1 text-xl font-extrabold text-ink">
                      {toFaDigits(sessions.filter((x) => x.episodeId === activeEpisode.id && x.status === "completed").length)}
                    </dd>
                  </div>
                  <div className="rounded-[11px] border border-line-soft p-3">
                    <dt className="text-xs text-ink-muted">شروع دوره</dt>
                    <dd className="num mt-1 font-extrabold text-ink">{formatJalali(activeEpisode.startDate)}</dd>
                  </div>
                  <div className="rounded-[11px] border border-line-soft p-3">
                    <dt className="text-xs text-ink-muted">درمانگر مسئول</dt>
                    <dd className="mt-1 font-extrabold text-ink">{activeEpisode.clinicianName ?? "—"}</dd>
                  </div>
                </dl>
                <div className="mt-4">
                  <ButtonLink href={`/episodes/${activeEpisode.id}`} variant="secondary">
                    مشاهده جزئیات دوره
                  </ButtonLink>
                </div>
              </>
            ) : (
              <EmptyState
                title={clinical ? "دوره‌ی درمان فعالی ندارد" : "نقش شما به جزئیات بالینی دسترسی ندارد"}
                action={can(ctx, "episode.manage") ? <ButtonLink href={`/patients/${id}/episodes/new`}>شروع دوره درمان</ButtonLink> : null}
              />
            )}
          </Card>
          {clinical ? (
            <Card title="آخرین رویدادها" description="جلسه‌ها و دوره‌های این بیمار">
              {sessions.length === 0 && episodes.length === 0 ? (
                <p className="text-sm text-ink-muted">هنوز رویدادی ثبت نشده است.</p>
              ) : (
                <ol className="me-1 border-s-2 border-line-soft ps-4">
                  {[
                    ...sessions.slice(0, 4).map((x) => ({
                      key: x.id,
                      at: x.scheduledStart,
                      title: x.status === "scheduled" ? "نوبت جلسه" : `جلسه‌ی ${label("sessionStatus", x.status)}`,
                      text: `${formatJalali(x.localDate)} · ${x.therapistName}`,
                      href: `/sessions/${x.id}`,
                    })),
                    ...episodes.slice(0, 2).map((e) => ({
                      key: e.id,
                      at: new Date(`${e.startDate}T00:00:00Z`),
                      title: `شروع دوره ${trackText(e)}`,
                      text: formatJalali(e.startDate),
                      href: `/episodes/${e.id}`,
                    })),
                  ]
                    .sort((a, b) => +b.at - +a.at)
                    .slice(0, 5)
                    .map((ev) => (
                      <li key={ev.key} className="relative pb-4 last:pb-0">
                        <span aria-hidden className="absolute inset-s-[-1.4rem] top-1.5 size-2.5 rounded-full bg-brand-500 ring-2 ring-white" />
                        <Link href={ev.href} className="text-sm font-bold text-ink hover:text-brand-600">
                          {ev.title}
                        </Link>
                        <p className="num text-xs text-ink-muted">{ev.text}</p>
                      </li>
                    ))}
                </ol>
              )}
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "episodes" ? (
        <Card title="دوره‌های درمان" description="هر مراجعه برای یک مشکل مشخص، یک دوره جداست.">
          {episodes.length === 0 ? (
            <EmptyState
              title="هنوز دوره درمانی ثبت نشده"
              action={can(ctx, "episode.manage") ? <ButtonLink href={`/patients/${id}/episodes/new`}>شروع اولین دوره</ButtonLink> : null}
            />
          ) : (
            <Table head={["مسیر بالینی", "تشخیص", "درمانگر", "وضعیت", "شروع", "پایان"]}>
              {episodes.map((e) => (
                <Tr key={e.id}>
                  <Td>
                    <Link href={`/episodes/${e.id}`} className="font-bold text-ink hover:text-brand-600">
                      {trackText(e)}
                    </Link>
                  </Td>
                  <Td className="max-w-sm truncate">{e.diagnosisText}</Td>
                  <Td>{e.clinicianName ?? "—"}</Td>
                  <Td>
                    <StatusBadge tone={EPISODE_TONE[e.status as keyof typeof EPISODE_TONE] ?? "neutral"}>{label("episodeStatus", e.status)}</StatusBadge>
                  </Td>
                  <Td className="num whitespace-nowrap">{formatJalali(e.startDate)}</Td>
                  <Td className="num whitespace-nowrap">{formatJalali(e.endDate)}</Td>
                </Tr>
              ))}
            </Table>
          )}
        </Card>
      ) : null}

      {tab === "sessions" ? (
        <Card title="جلسات" description="همه‌ی جلسه‌های دوره‌های این بیمار، از جدیدترین">
          {sessions.length === 0 ? (
            <EmptyState title="هنوز جلسه‌ای ثبت نشده" />
          ) : (
            <Table head={["تاریخ", "ساعت", "دوره", "درمانگر", "وضعیت"]}>
              {sessions.map((x) => (
                <Tr key={x.id}>
                  <Td className="num whitespace-nowrap">
                    <Link href={`/sessions/${x.id}`} className="font-bold text-ink hover:text-brand-600">
                      {formatJalali(x.localDate)}
                    </Link>
                  </Td>
                  <Td className="ltr num whitespace-nowrap text-start">{toFaDigits(`${x.localStart}–${x.localEnd}`)}</Td>
                  <Td>{label("track", x.primaryTrack)}</Td>
                  <Td>{x.therapistName}</Td>
                  <Td>
                    <StatusBadge tone={SESSION_TONE[x.status as keyof typeof SESSION_TONE] ?? "neutral"}>{label("sessionStatus", x.status)}</StatusBadge>
                  </Td>
                </Tr>
              ))}
            </Table>
          )}
        </Card>
      ) : null}

      {tab === "owners" ? (
        <Card title="سرپرستان" description="اطلاعات تماس فقط برای نقش‌های مجاز نمایش داده می‌شود.">
          <ul className="divide-y divide-line-soft">
            {patient.owners.map((o) => (
              <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div>
                  <p className="font-bold text-ink">{o.fullName}</p>
                  <p className="ltr num text-start text-sm text-ink-muted">
                    {toFaDigits(o.mobile)}
                    {o.phone ? ` · ${toFaDigits(o.phone)}` : ""}
                  </p>
                  {o.address ? <p className="mt-1 text-sm text-ink-muted">{o.address}</p> : null}
                </div>
                <div className="flex gap-1.5">
                  <Badge>{label("relation", o.relationCode)}</Badge>
                  {o.isPrimary ? <Badge tone="blue">اصلی</Badge> : null}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {can(ctx, "record.delete") ? (
        <DeleteRecordForm
          action={deletePatientAction.bind(null, id)}
          title="حذف پرونده‌ی این بیمار"
          consequence="پرونده‌ی بیمار با همه‌ی دوره‌های درمان و جلسه‌هایش"
          confirmLabel="حذف پرونده"
        />
      ) : null}
    </div>
  );
}
