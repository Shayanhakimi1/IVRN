import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { getBillingSettings } from "@/modules/billing/service";
import { getBookingTarget, getSchedulingSettings, listModalityDefinitions, listTherapists } from "@/modules/sessions/service";
import { formatJalali, todayIso, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requirePagePermission } from "@/shared/http/guard";
import { Badge, Card, EmptyState, Loading, PageHeader } from "@/ui/components";
import { label } from "@/ui/labels";
import { WEEK_DAYS } from "@/ui/sessions/calendar";
import { BookingForms } from "@/ui/sessions/schedule-form";

export const metadata: Metadata = { title: "نوبت‌دهی" };

export default function BookPage({ params }: PageProps<"/patients/[id]/book">) {
  return (
    <Suspense fallback={<Loading />}>
      <Book params={params} />
    </Suspense>
  );
}

/**
 * Booking for reception (and anyone with `session.schedule`) without the clinical record: the
 * patient, who treats them, upcoming appointments and the booking forms — no diagnosis or notes.
 */
async function Book({ params }: { params: PageProps<"/patients/[id]/book">["params"] }) {
  const ctx = await requirePagePermission("session.schedule");
  const { id } = await params;
  const target = await getBookingTarget(ctx, id).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR")) notFound();
    throw e;
  });
  const [therapists, scheduling, services, billing] = await Promise.all([listTherapists(ctx), getSchedulingSettings(ctx), listModalityDefinitions(ctx), getBillingSettings(ctx)]);
  const prices = new Map(billing.services.map((x) => [x.id, x.price]));
  const bookForOthers = can(ctx, "session.schedule_others");
  const self = therapists.find((t) => t.id === ctx.userId);
  const { patient, episode, upcoming } = target;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`نوبت‌دهی: ${patient.name}`}
        description={`پرونده ${toFaDigits(patient.code)} · ${label("species", patient.speciesCode)}${patient.ownerName ? ` · سرپرست: ${patient.ownerName}` : ""}`}
        crumbs={[
          { href: "/patients", text: "پرونده بیماران" },
          { href: `/patients/${patient.id}`, text: patient.name },
        ]}
      />
      {!episode ? (
        <EmptyState title="این بیمار دوره‌ی درمان فعالی ندارد">برای نوبت‌دهی، اول درمانگر یا مدیر مرکز باید دوره‌ی درمان را شروع کند.</EmptyState>
      ) : (
        <>
          <Card title="نوبت‌های پیش رو" description={`دوره‌ی فعال از ${formatJalali(episode.startDate)}${episode.clinicianName ? ` · درمانگر مسئول: ${episode.clinicianName}` : ""}`}>
            {upcoming.length === 0 ? (
              <p className="text-sm text-ink-muted">نوبت آینده‌ای ثبت نشده است.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {upcoming.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
                    <span className="min-w-20 text-ink-muted">{WEEK_DAYS[(new Date(`${s.localDate}T12:00:00Z`).getUTCDay() + 1) % 7]}</span>
                    <span className="num min-w-24 font-semibold text-ink">{formatJalali(s.localDate)}</span>
                    <span className="num ltr text-ink-soft">{toFaDigits(`${s.localStart}–${s.localEnd}`)}</span>
                    <span className="text-ink-muted">{s.therapistName}</span>
                    {s.seriesId ? <Badge tone="purple">سری</Badge> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="نوبت دهی">
            {bookForOthers || self ? (
              <BookingForms
                episodeId={episode.id}
                today={todayIso(scheduling.timeZone)}
                slotMinutes={scheduling.slotMinutes}
                ownerName={patient.ownerName}
                services={services.map((d) => ({ value: d.id, label: d.labelFa, price: prices.get(d.id) ?? null }))}
                canEditFees={can(ctx, "billing.manage") || Boolean(billing.therapistCanEditFees)}
                therapists={therapists.map((t) => ({ value: t.id, label: `${t.fullName} (${label("role", t.roleCode)})` }))}
                defaultTherapistId={self?.id}
                lockedTherapist={!bookForOthers && self ? { id: self.id, name: self.fullName } : undefined}
                targetBodyCode={episode.targetBodyCodes.length === 1 ? episode.targetBodyCodes[0] : undefined}
              />
            ) : (
              <p className="text-sm text-ink-muted">نقش شما نوبت برای درمانگران دیگر ثبت نمی‌کند.</p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
