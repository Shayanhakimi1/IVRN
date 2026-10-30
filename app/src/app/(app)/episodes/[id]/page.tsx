import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { listAssessments } from "@/modules/assessments/service";
import { can } from "@/modules/auth/context";
import { getBillingSettings, listEpisodeBilling } from "@/modules/billing/service";
import { listGoals } from "@/modules/goals/service";
import { listMeasureDefinitions } from "@/modules/measures/service";
import { getEpisodeProgress } from "@/modules/progress/service";
import { getEpisode } from "@/modules/episodes/service";
import { ensureReadyForms } from "@/modules/templates/ready-forms";
import { getOwnerLink, listGuides } from "@/modules/exercises/service";
import { listEpisodeImages } from "@/modules/referrals/service";
import { listHomeExercises } from "@/modules/sessions/home-exercises";
import { getSchedulingSettings, listEpisodeSessions, listModalityDefinitions, listTherapists } from "@/modules/sessions/service";
import { formatDateTimeFa, formatJalali, todayIso, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { clinicalEvaluationEnabled } from "@/shared/config/features";
import { requirePagePermission } from "@/shared/http/guard";
import { NoticeBanner, SectionBanner } from "@/ui/banners";
import { EpisodeBilling } from "@/ui/billing/invoice-panel";
import { OwnerLinkPanel } from "@/ui/exercises/library";
import { Badge, ButtonLink, Card, DefinitionList, Loading, StatusBadge } from "@/ui/components";
import { PrintIcon, PulseIcon } from "@/ui/icons";
import { GoalForm } from "@/ui/goals/goal-forms";
import { toGoalMeasures } from "@/ui/goals/goal-measures";
import { GoalList } from "@/ui/goals/goal-list";
import { label, labels, trackText } from "@/ui/labels";
import { DeleteRecordForm } from "@/ui/delete-record";
import { deleteEpisodeAction } from "@/app/actions/clinical";
import { rial } from "@/ui/money";
import { NextReleaseNotice } from "@/ui/next-release";
import { ProgressPanel } from "@/ui/progress/progress-panel";
import { ImageGallery } from "@/ui/referrals/imaging";
import { HomeExerciseList, PrescribeExerciseForm } from "@/ui/sessions/home-exercises";
import { BookingForms } from "@/ui/sessions/schedule-form";
import { sessionCount } from "@/ui/sessions/format";
import { SessionList } from "@/ui/sessions/session-list";
import { EpisodeStatusForm } from "./status-form";

export const metadata: Metadata = { title: "دوره درمان" };

export default function EpisodePage({ params }: PageProps<"/episodes/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Episode params={params} />
    </Suspense>
  );
}

const Text = ({ value }: { value: string | null }) =>
  value ? <p className="whitespace-pre-line text-[15px] leading-8 text-ink">{value}</p> : <p className="text-sm text-ink-faint">ثبت نشده</p>;

const TONE = {
  active: "green",
  paused: "amber",
  discharged: "neutral",
} as const;

async function Episode({ params }: { params: PageProps<"/episodes/[id]">["params"] }) {
  const ctx = await requirePagePermission("episode.read");
  const { id } = await params;
  const {
    episode: e,
    patient,
    facilityName,
    clinicianName,
    ownerName,
    sessionsDone,
    sessionsPlanned,
    sessionsIncome,
  } = await getEpisode(ctx, id).catch((err) => {
    if (isAppError(err) && (err.code === "NOT_FOUND" || err.code === "VALIDATION_ERROR")) notFound();
    throw err;
  });
  const canSchedule = can(ctx, "session.schedule") && e.status === "active";
  const canGoals = can(ctx, "goal.manage") && e.status !== "discharged";
  // Clinical evaluation (assessments, goals, progress) is held back for the next release.
  const evaluation = clinicalEvaluationEnabled();
  // Goals and assessments need the ready forms and their measures published in this center.
  if (evaluation && (canGoals || can(ctx, "assessment.create"))) await ensureReadyForms(ctx);
  const canBill = can(ctx, "billing.issue");
  const [sessions, exercises, therapists, scheduling, services, assessmentList, goals, measures, images, billing, billingDays, progress] = await Promise.all([
    listEpisodeSessions(ctx, e.id),
    listHomeExercises(ctx, e.id),
    canSchedule ? listTherapists(ctx) : Promise.resolve([]),
    getSchedulingSettings(ctx),
    canSchedule ? listModalityDefinitions(ctx) : Promise.resolve([]),
    evaluation ? listAssessments(ctx, { episodeId: e.id, limit: 50 }) : Promise.resolve({ items: [], nextCursor: null }),
    evaluation ? listGoals(ctx, { episodeId: e.id }) : Promise.resolve([]),
    evaluation && canGoals ? listMeasureDefinitions(ctx, { status: "published" }) : Promise.resolve([]),
    listEpisodeImages(ctx, e.id),
    canSchedule ? getBillingSettings(ctx) : Promise.resolve(null),
    canBill ? listEpisodeBilling(ctx, e.id) : Promise.resolve([]),
    evaluation ? getEpisodeProgress(ctx, e.id) : Promise.resolve([]),
  ]);
  const canExercise = can(ctx, "home_exercise.manage");
  const [guides, ownerLink] = await Promise.all([canExercise && e.status !== "discharged" ? listGuides(ctx) : Promise.resolve([]), getOwnerLink(ctx, e.id)]);
  const prices = new Map((billing?.services ?? []).map((x) => [x.id, x.price]));
  // A therapist books only for themselves; the admin, manager and reception choose the therapist.
  const bookForOthers = can(ctx, "session.schedule_others");
  const self = therapists.find((t) => t.id === ctx.userId);
  const lockedTherapist = !bookForOthers && self ? { id: self.id, name: self.fullName } : undefined;

  return (
    <div className="space-y-6">
      <Link href={`/patients/${patient.id}`} className="text-sm text-ink-muted hover:text-ink">
        بازگشت به پرونده {patient.name}
      </Link>
      <SectionBanner
        title={`${trackText(e)}: ${patient.name}`}
        description={`پرونده ${toFaDigits(patient.localPatientCode)} · ${facilityName}${sessionsPlanned ? ` · جلسه ${sessionCount(sessionsDone, sessionsPlanned)}` : ""}`}
        icon={<PulseIcon className="size-6" />}
        actions={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={TONE[e.status as keyof typeof TONE] ?? "neutral"} live={e.status === "active"}>
              {label("episodeStatus", e.status)}
            </StatusBadge>
            <Link href={`/episodes/${e.id}/summary`} className="btn btn-secondary min-h-10 gap-1.5">
              <PrintIcon className="size-4" />
              گزارش خلاصه بیمار
            </Link>
          </span>
        }
      />

      {e.status === "paused" ? <NoticeBanner tone="waiting" title="این دوره موقتاً متوقف شده است" /> : null}
      {e.status === "discharged" ? (
        <NoticeBanner
          tone="success"
          title={`ترخیص در ${formatJalali(e.endDate)}`}
          action={can(ctx, "episode.manage") ? { href: `/patients/${patient.id}/episodes/new`, label: "دوره درمان جدید" } : undefined}
        >
          {e.dischargeReason}
        </NoticeBanner>
      ) : null}

      <Card title="خلاصه دوره">
        <DefinitionList
          items={[
            { label: "سرپرست", value: ownerName },
            { label: "تشخیص", value: e.diagnosisText },
            { label: "مسیر بالینی", value: trackText(e) },
            { label: "عضو هدف", value: labels("targetBody", e.targetBodyCodes, e.targetBodyCode) },
            {
              label: "وزن",
              value: e.weightKg ? `${toFaDigits(Number(e.weightKg))} کیلوگرم` : "—",
            },
            { label: "ارجاع", value: label("referral", e.referralSource) },
            { label: "درمانگر مسئول", value: clinicianName },
            { label: "شروع دوره", value: formatJalali(e.startDate) },
            { label: "شروع علائم", value: formatJalali(e.onsetDate) },
            { label: "تاریخ جراحی", value: formatJalali(e.surgeryDate) },
            { label: "پایان دوره", value: formatJalali(e.endDate) },
            {
              label: "آخرین به‌روزرسانی",
              value: formatDateTimeFa(e.updatedAt),
            },
          ]}
        />
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="عمل جراحی انجام شده">
          <Text value={e.surgeryPerformed} />
        </Card>
        <Card title="History">
          <Text value={e.historyText} />
        </Card>
        <Card title="Animal Finding">
          <Text value={e.findingsText} />
        </Card>
        <Card title="Surgery Description">
          <Text value={e.surgeryDescription} />
        </Card>
        <Card title="Note">
          <Text value={e.notes} />
        </Card>
        <Card title="Prescription">
          <Text value={e.prescription} />
        </Card>
        <Card title="داروها و موارد احتیاط">
          <Text
            value={
              [
                (e.comorbidities as string[]).length ? `بیماری‌های همراه: ${(e.comorbidities as string[]).join("، ")}` : null,
                e.medications ? `${e.medications}${e.medicationsReviewedOn ? `\nبازبینی داروها: ${formatJalali(e.medicationsReviewedOn)}` : ""}` : null,
                e.precautions,
              ]
                .filter(Boolean)
                .join("\n\n") || null
            }
          />
        </Card>
      </div>

      <Card
        title="جلسه‌های درمان"
        description={
          sessions.length
            ? `${toFaDigits(sessionsDone)} جلسه انجام‌شده از ${toFaDigits(sessionsPlanned)} نوبت${sessions.length > sessionsPlanned ? ` · ${toFaDigits(sessions.length - sessionsPlanned)} لغو یا عدم مراجعه` : ""}`
            : undefined
        }
      >
        <SessionList sessions={sessions} />
        {canSchedule && (bookForOthers || lockedTherapist) ? (
          <div id="booking" className="mt-5 scroll-mt-24 border-t border-line-soft pt-5">
            <h3 className="mb-3 text-sm font-bold text-ink">نوبت دهی</h3>
            <BookingForms
              episodeId={e.id}
              today={todayIso(scheduling.timeZone)}
              slotMinutes={scheduling.slotMinutes}
              ownerName={ownerName}
              services={services.map((d) => ({
                value: d.id,
                label: d.labelFa,
                price: prices.get(d.id) ?? null,
              }))}
              canEditFees={can(ctx, "billing.manage") || Boolean(billing?.therapistCanEditFees)}
              therapists={therapists.map((t) => ({
                value: t.id,
                label: `${t.fullName} (${label("role", t.roleCode)})`,
              }))}
              defaultTherapistId={self?.id}
              lockedTherapist={lockedTherapist}
              targetBodyCode={e.targetBodyCodes.length === 1 ? e.targetBodyCodes[0] : undefined}
            />
          </div>
        ) : null}
      </Card>

      <Card title="تصویربرداری تشخیصی" description="رادیوگرافی، سونوگرافی، اکو و گزارش‌هایی که جراح ارجاع‌دهنده فرستاده است (فقط مشاهده).">
        <ImageGallery images={images} empty="تصویری برای این دوره ثبت نشده است. تصاویر تشخیصی را جراح ارجاع‌دهنده همراه ارجاع می‌فرستد." />
      </Card>

      {canBill ? (
        <Card
          id="billing"
          title="صورت‌حساب"
          description="برای هر روز جلسه یک فاکتور: خدمات همان روز با هزینه و جمع. صاحب حیوان پس از هر جلسه در مرکز پرداخت می‌کند و فاکتور فقط برای مشاهده‌ی اوست."
        >
          <p className="num mb-4 rounded-xl bg-surface px-4 py-3 text-sm text-ink-soft ring-1 ring-line-soft">
            جمع هزینه‌ی {toFaDigits(sessionsDone)} جلسه‌ی انجام‌شده‌ی این دوره: <strong className="text-ink">{rial(Number(sessionsIncome))}</strong>
          </p>
          <EpisodeBilling days={billingDays} canVoid={can(ctx, "billing.manage")} />
        </Card>
      ) : null}

      <Card id="home" title="تمرین در منزل" description="برنامه‌ای که صاحب حیوان بین جلسه‌ها اجرا می‌کند.">
        <HomeExerciseList items={exercises} canManage={canExercise} today={todayIso(scheduling.timeZone)} />
        {canExercise && e.status !== "discharged" ? (
          <div className="mt-5 border-t border-line-soft pt-5">
            <PrescribeExerciseForm
              episodeId={e.id}
              guides={guides.map((g) => ({
                value: g.id,
                label: g.media.length ? `${g.title} (${toFaDigits(g.media.length)} فایل)` : g.title,
              }))}
            />
          </div>
        ) : null}
        <div className="mt-5 border-t border-line-soft pt-5">
          <h3 className="text-sm font-bold text-ink">لینک برنامه‌ی تمرین برای صاحب حیوان</h3>
          <p className="mb-3 mt-0.5 text-xs text-ink-muted">
            صاحب حیوان بدون ورود، تمرین‌های فعال را با توضیح، فیلم و عکس آموزشی و نوبت‌های بعدی می‌بیند. ساخت لینک تازه، لینک قبلی را از کار می‌اندازد.
          </p>
          <OwnerLinkPanel episodeId={e.id} link={ownerLink} canManage={canExercise && e.status !== "discharged"} />
        </div>
      </Card>

      {!evaluation ? <NextReleaseNotice compact /> : null}

      {evaluation ? (
        <Card
          title="ارزیابی‌های بالینی"
          description="هر ارزیابی به نسخه‌ی دقیق فرم وصل است. ارزیابی نهایی فقط با اصلاحیه‌ی دلیل‌دار تغییر می‌کند."
          actions={
            <span className="flex flex-wrap gap-2">
              {assessmentList.items.filter((a) => a.status === "finalized").length >= 2 ? (
                <ButtonLink href={`/episodes/${e.id}/compare`} variant="secondary">
                  مقایسه‌ی ارزیابی‌ها
                </ButtonLink>
              ) : null}
              {can(ctx, "assessment.create") && e.status !== "discharged" ? (
                <ButtonLink href={`/assessments/new?episodeId=${e.id}`}>ارزیابی جدید</ButtonLink>
              ) : null}
            </span>
          }
        >
          {assessmentList.items.length === 0 ? (
            <p className="text-sm text-ink-muted">هنوز ارزیابی‌ای برای این دوره ثبت نشده است.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {assessmentList.items.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                  <Link href={`/assessments/${a.id}`} className="font-bold text-ink hover:text-brand-600">
                    {label("assessmentKind", a.kind)}
                  </Link>
                  <span className="text-sm text-ink-muted">
                    {a.templateName} · نسخه {toFaDigits(a.versionNumber)}
                  </span>
                  <span className="num text-sm text-ink-muted">{formatDateTimeFa(a.assessedAt)}</span>
                  <span className="text-sm text-ink-muted">{a.assessorName}</span>
                  <span className="ms-auto flex gap-1">
                    <StatusBadge tone={a.status === "finalized" ? "green" : "amber"}>{label("assessmentStatus", a.status)}</StatusBadge>
                    {a.amendmentCount ? <Badge tone="purple">{toFaDigits(a.amendmentCount)} اصلاحیه</Badge> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {evaluation ? (
        <Card
          id="progress"
          title="روند بهبود"
          description="مقادیر هر معیار در طول دوره، تغییر نسبت به اولین اندازه‌گیری و پیشرفت به سوی هر هدف. داده‌ی ثبت‌نشده خالی می‌ماند، نه صفر."
        >
          <ProgressPanel measures={progress} />
        </Card>
      ) : null}

      {evaluation ? (
        <Card
          id="goals"
          title="اهداف درمان"
          description="هر هدف یک معیار، مقدار پایه، مقدار هدف با همان واحد، جهت بهبود و موعد دارد. تغییر هدف با دلیل ثبت می‌شود."
        >
          <GoalList goals={goals} canManage={can(ctx, "goal.manage")} />
          {canGoals ? (
            <div className="mt-5 border-t border-line-soft pt-5">
              {measures.length ? (
                <GoalForm episodeId={e.id} track={e.primaryTrack} measures={toGoalMeasures(measures, progress)} />
              ) : (
                <p className="text-sm text-ink-muted">هنوز معیار منتشرشده‌ای در این مرکز نیست.</p>
              )}
            </div>
          ) : null}
        </Card>
      ) : null}

      {can(ctx, "episode.manage") ? (
        <Card
          title={e.status === "discharged" ? "بازگشایی دوره" : "تغییر وضعیت دوره"}
          description={
            e.status === "discharged"
              ? "اگر درمان همین مشکل ادامه دارد، دوره را دوباره باز کنید؛ برای مشکل تازه، «دوره درمان جدید» بسازید. دلیل ثبت می‌شود."
              : "توقف موقت، ادامه یا ترخیص. دلیل هر تغییر ثبت می‌شود."
          }
        >
          <EpisodeStatusForm episodeId={e.id} status={e.status} today={todayIso()} />
        </Card>
      ) : null}

      {can(ctx, "record.delete") ? (
        <DeleteRecordForm
          action={deleteEpisodeAction.bind(null, e.id)}
          title="حذف این دوره درمان"
          consequence="این دوره با همه‌ی جلسه‌هایش"
          confirmLabel="حذف دوره درمان"
        />
      ) : null}
    </div>
  );
}
