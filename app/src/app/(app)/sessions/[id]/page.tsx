import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { getBillingSettings, getSessionBilling } from "@/modules/billing/service";
import { listMeasureDefinitions } from "@/modules/measures/service";
import { getEpisodeProgress } from "@/modules/progress/service";
import { listSessionMeasurements } from "@/modules/sessions/measurements";
import { getSession, listModalityDefinitions, listTherapists } from "@/modules/sessions/service";
import { toGoalMeasures } from "@/ui/goals/goal-measures";
import { SessionMeasurements } from "@/ui/sessions/session-measurements";
import { formatDateTimeFa, formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requirePagePermission } from "@/shared/http/guard";
import { NoticeBanner, SectionBanner } from "@/ui/banners";
import { DayInvoice } from "@/ui/billing/invoice-panel";
import { Badge, Card, DefinitionList, Loading, StatusBadge } from "@/ui/components";
import { PulseIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { rial } from "@/ui/money";
import { formatParameters, formatServiceRow, sessionCount } from "@/ui/sessions/format";
import { RescheduleForm } from "@/ui/sessions/schedule-form";
import { AddModalityForm, CancelSessionForm, DeleteModalityButton, EditModalityForm, FinalizeButton, RecordSessionForm } from "@/ui/sessions/session-forms";
import { SESSION_TONE } from "@/ui/sessions/session-list";
import { clinicalEvaluationEnabled } from "@/shared/config/features";

export const metadata: Metadata = { title: "جلسه درمان" };

export default function SessionPage({ params }: PageProps<"/sessions/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Session params={params} />
    </Suspense>
  );
}

async function Session({ params }: { params: PageProps<"/sessions/[id]">["params"] }) {
  const ctx = await requirePagePermission("episode.read");
  const { id } = await params;
  const data = await getSession(ctx, id).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR")) notFound();
    throw e;
  });
  const s = data.session;
  const open = s.status === "scheduled" || s.status === "completed";
  const canRecord = can(ctx, "session.record") && open && (!s.finalizedAt || can(ctx, "session.finalize"));
  const canManage = can(ctx, "session.schedule") && s.status === "scheduled";
  const canBill = can(ctx, "billing.issue");
  const bookForOthers = can(ctx, "session.schedule_others");
  const [definitions, therapists, billing, day, sessionMeasures, published, progress] = await Promise.all([
    canRecord ? listModalityDefinitions(ctx) : Promise.resolve([]),
    canManage ? listTherapists(ctx) : Promise.resolve([]),
    canRecord ? getBillingSettings(ctx) : Promise.resolve(null),
    canBill && open ? getSessionBilling(ctx, s.id) : Promise.resolve(null),
    open && clinicalEvaluationEnabled() ? listSessionMeasurements(ctx, s.id) : Promise.resolve([]),
    canRecord && clinicalEvaluationEnabled() ? listMeasureDefinitions(ctx, { status: "published" }) : Promise.resolve([]),
    canRecord && clinicalEvaluationEnabled() ? getEpisodeProgress(ctx, s.episodeId) : Promise.resolve([]),
  ]);
  // The episode's goal measures first: they are the plan's selected measurements.
  const goalCodes = new Set(progress.filter((m) => m.goals.length).map((m) => m.code));
  const goalMeasures = toGoalMeasures(published, progress)
    .map((m) => ({ ...m, planned: goalCodes.has(m.code) }))
    .sort((a, b) => Number(b.planned) - Number(a.planned));
  const fees = {
    prices: Object.fromEntries((billing?.services ?? []).map((x) => [x.id, x.price])),
    canEdit: can(ctx, "billing.manage") || Boolean(billing?.therapistCanEditFees),
  };
  // An invoiced service is frozen: no delete, no fee change (enforced in the service too).
  const invoiced = new Set((day?.services ?? []).filter((x) => x.invoiced).map((x) => x.id));
  const total = data.modalities.reduce((sum, m) => sum + (m.feeAmount ?? 0), 0);
  const started = s.scheduledStart <= new Date();

  return (
    <div className="space-y-6">
      <Link href={`/episodes/${s.episodeId}`} className="text-sm text-ink-muted hover:text-ink">
        بازگشت به دوره درمان {data.patientName}
      </Link>
      <SectionBanner
        title={`جلسه ${data.patientName}`}
        description={`${open ? `جلسه ${sessionCount(data.ordinal, data.planned)} · ` : ""}${formatJalali(data.local.date)} · ${toFaDigits(`${data.local.start} تا ${data.local.end}`)} · ${data.therapistName} · ${data.facilityName}`}
        icon={<PulseIcon className="size-6" />}
        actions={
          <span className="flex flex-wrap gap-1.5">
            {s.finalizedAt ? <Badge tone="blue">نهایی‌شده</Badge> : null}
            <StatusBadge tone={SESSION_TONE[s.status as keyof typeof SESSION_TONE] ?? "neutral"}>{label("sessionStatus", s.status)}</StatusBadge>
          </span>
        }
      />

      {data.precautions ? (
        <NoticeBanner tone="warning" title="موارد احتیاط این دوره">
          <span className="whitespace-pre-line">{data.precautions}</span>
        </NoticeBanner>
      ) : null}
      {s.overlapOverrideReason ? (
        <NoticeBanner tone="info" title="با وجود تداخل زمانی ثبت شده">
          {s.overlapOverrideReason}
        </NoticeBanner>
      ) : null}
      {s.status === "cancelled" || s.status === "no_show" ? (
        <NoticeBanner tone="waiting" title={label("sessionStatus", s.status)}>
          {s.cancelReason}
        </NoticeBanner>
      ) : null}
      {s.finalizedAt ? (
        <NoticeBanner tone="success" title={`نهایی‌شده در ${formatDateTimeFa(s.finalizedAt)}`}>
          تغییر بعد از نهایی‌سازی فقط با ثبت دلیل اصلاح ممکن است و در سابقه‌ی ممیزی می‌ماند.
        </NoticeBanner>
      ) : null}

      <Card title="خلاصه">
        <DefinitionList
          items={[
            { label: "مسیر بالینی", value: label("track", data.primaryTrack) },
            { label: "تشخیص", value: data.diagnosisText },
            { label: "تحمل جلسه", value: label("tolerance", s.toleranceCode) },
            {
              label: "پاسخ کلی بیمار",
              value: s.overallResponse ? label("sessionResponse", s.overallResponse) : "—",
            },
            {
              label: "وضعیت پس از جلسه",
              value: s.postSessionStatus ? label("postSessionStatus", s.postSessionStatus) : "—",
            },
            {
              label: "درد پیش از جلسه",
              value: s.prePainScore != null ? `${toFaDigits(s.prePainScore)} از ۱۰` : "—",
            },
            {
              label: "شروع و پایان واقعی",
              value: data.local.startedTime ? toFaDigits(`${data.local.startedTime} تا ${data.local.endedTime ?? "—"}`) : "—",
            },
            {
              label: "تاریخ پیگیری",
              value: s.followUpDate ? formatJalali(s.followUpDate) : "—",
            },
            {
              label: "نیاز به ارزیابی جامع",
              value: s.needsComprehensiveAssessment ? "بله" : "خیر",
            },
          ]}
        />
      </Card>

      <Card title="ثبت خدمات درمانی" description="سرویس‌های این جلسه با عضو هدف، ارزیابی پیشرفت، زمان تمرین و هزینه.">
        {data.modalities.length === 0 ? (
          <p className="text-sm text-ink-muted">خدمتی ثبت نشده است.</p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {data.modalities.map((m) => (
              <li key={m.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-ink">{m.labelFa}</p>
                    <p className="text-sm text-ink-soft">{formatServiceRow(m) || "اطلاعات سرویس هنوز ثبت نشده است."}</p>
                    {formatParameters(m.parameterSchema, m.prescribedParameters) ? (
                      <p className="text-xs text-ink-muted">تجویزشده: {formatParameters(m.parameterSchema, m.prescribedParameters)}</p>
                    ) : null}
                    {formatParameters(m.parameterSchema, m.performedParameters) ? (
                      <p className="text-xs text-ink-muted">اجراشده: {formatParameters(m.parameterSchema, m.performedParameters)}</p>
                    ) : null}
                  </div>
                  {canRecord && !s.finalizedAt && !invoiced.has(m.id) ? <DeleteModalityButton modalityId={m.id} /> : null}
                </div>
                {canRecord ? <EditModalityForm row={m} finalized={Boolean(s.finalizedAt)} canEditFee={fees.canEdit} /> : null}
              </li>
            ))}
          </ul>
        )}
        {total > 0 && !day ? (
          <p className="mt-2 flex items-center justify-between rounded-xl bg-surface px-4 py-2.5 text-sm font-bold text-ink">
            <span>جمع هزینه‌ی خدمات این جلسه</span>
            <span className="num text-brand-700">{rial(total)}</span>
          </p>
        ) : null}
        {canRecord ? (
          <div className="mt-5 border-t border-line-soft pt-5">
            <AddModalityForm sessionId={s.id} definitions={definitions} finalized={Boolean(s.finalizedAt)} fees={fees} lastPrescribed={data.lastPrescribed} />
          </div>
        ) : null}
      </Card>

      {day ? (
        <Card
          id="invoice"
          title={`فاکتور جلسه‌ی ${formatJalali(day.localDate)}`}
          description="خدمات همین روز با هزینه‌ی هرکدام و جمع کل. پس از پایان جلسه صادر می‌شود و لینکش را همان موقع برای صاحب حیوان می‌فرستید."
        >
          <DayInvoice day={day} canVoid={can(ctx, "billing.manage")} />
        </Card>
      ) : null}

      {canRecord ? (
        <Card title={s.finalizedAt ? "اصلاح جلسه" : "ثبت جلسه"}>
          <RecordSessionForm
            sessionId={s.id}
            values={{
              status: s.status,
              finalized: Boolean(s.finalizedAt),
              startedTime: data.local.startedTime,
              endedTime: data.local.endedTime,
              preSessionNotes: s.preSessionNotes,
              preNewSymptoms: s.preNewSymptoms,
              preFunctionStatus: s.preFunctionStatus,
              prePainScore: s.prePainScore,
              toleranceCode: s.toleranceCode,
              overallResponse: s.overallResponse,
              postSessionStatus: s.postSessionStatus,
              responseNotes: s.responseNotes,
              adverseEvent: s.adverseEvent,
              protocolChange: s.protocolChange,
              exerciseNotes: s.exerciseNotes,
              nextPlan: s.nextPlan,
              followUpDate: s.followUpDate,
              needsComprehensiveAssessment: s.needsComprehensiveAssessment,
            }}
          />
        </Card>
      ) : null}

      {open && clinicalEvaluationEnabled() ? (
        <Card
          id="measurements"
          title="اندازه‌گیری‌های منتخب جلسه"
          description="فقط معیارهایی که در برنامه‌ی این دوره پیگیری می‌شوند، نه همه‌ی معیارها. هر مقدار به همان نمودار «روند بهبود» اضافه می‌شود."
        >
          <SessionMeasurements sessionId={s.id} rows={sessionMeasures} measures={goalMeasures} canRecord={canRecord} />
        </Card>
      ) : null}

      {can(ctx, "session.finalize") && s.status === "completed" && !s.finalizedAt ? (
        <Card title="نهایی‌سازی" description="پس از نهایی‌سازی، جلسه قفل می‌شود و هر تغییر با دلیل اصلاح ثبت خواهد شد.">
          <FinalizeButton sessionId={s.id} />
        </Card>
      ) : null}

      {canManage ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* A therapist moves only their own appointments, and keeps their own name on them. */}
          {bookForOthers || s.therapistId === ctx.userId ? (
            <Card title={bookForOthers ? "تغییر زمان یا درمانگر" : "تغییر زمان"}>
              <RescheduleForm
                sessionId={s.id}
                slotMinutes={data.slotMinutes}
                therapists={therapists.map((t) => ({
                  value: t.id,
                  label: t.fullName,
                }))}
                values={{
                  date: data.local.date,
                  start: data.local.start,
                  end: data.local.end,
                  therapistId: s.therapistId,
                }}
                lockedTherapist={bookForOthers ? undefined : { id: ctx.userId, name: data.therapistName }}
              />
            </Card>
          ) : null}
          <Card title="لغو یا عدم مراجعه">
            <CancelSessionForm sessionId={s.id} canNoShow={started} inSeries={Boolean(s.seriesId)} />
          </Card>
        </div>
      ) : null}
    </div>
  );
}
