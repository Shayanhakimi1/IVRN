import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getAssessment } from "@/modules/assessments/service";
import { can } from "@/modules/auth/context";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requirePagePermission } from "@/shared/http/guard";
import { listMeasureDefinitions } from "@/modules/measures/service";
import { getEpisodeProgress } from "@/modules/progress/service";
import { toGoalMeasures } from "@/ui/goals/goal-measures";
import { AmendmentHistory, AssessmentView } from "@/ui/assessment/assessment-view";
import { AssessmentEditor } from "@/ui/assessment/editors";
import { EpisodeGoals } from "@/ui/assessment/episode-goals";
import { AssessmentSteps } from "@/ui/assessment/steps";
import { NoticeBanner } from "@/ui/banners";
import { ButtonLink, Card, Loading, PageHeader, StatusBadge } from "@/ui/components";
import { label } from "@/ui/labels";
import { initialAnswers } from "./initial";

export const metadata: Metadata = { title: "ارزیابی بالینی" };

export default function AssessmentPage({ params, searchParams }: PageProps<"/assessments/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Assessment params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Assessment({ params, searchParams }: { params: PageProps<"/assessments/[id]">["params"]; searchParams: PageProps<"/assessments/[id]">["searchParams"] }) {
  const ctx = await requirePagePermission("episode.read");
  const { id } = await params;
  const sp = await searchParams;
  const data = await getAssessment(ctx, id).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR" || e.code === "FORBIDDEN")) notFound();
    throw e;
  });
  const { assessment: a, snapshot, versionNumber, episode } = data;
  const draft = a.status === "draft";
  const editable = draft && can(ctx, "assessment.create");
  const progress = editable ? await getEpisodeProgress(ctx, a.episodeId) : [];
  const goals = progress.flatMap((m) => m.goals.map((g) => ({ ...g, measure: m.labelFa, decimals: m.decimals })));
  const goalMeasures = editable && can(ctx, "goal.manage") ? toGoalMeasures(await listMeasureDefinitions(ctx, { status: "published" }), progress) : [];

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${label("assessmentKind", a.kind)} · ${episode.patientName}`}
        description={`${snapshot.nameFa} · نسخه ${toFaDigits(versionNumber)} · ارزیاب: ${data.assessorName ?? "—"} · ${formatDateTimeFa(a.assessedAt)}`}
        crumbs={[
          { href: "/assessments", text: "ارزیابی‌های بالینی" },
          { href: `/episodes/${a.episodeId}`, text: `دوره ${label("track", episode.primaryTrack)}` },
        ]}
        actions={
          <>
            <StatusBadge tone={draft ? "amber" : "green"}>{label("assessmentStatus", a.status)}</StatusBadge>
            {!draft && can(ctx, "assessment.amend") ? (
              <ButtonLink href={`/assessments/${a.id}/amend`} variant="secondary">
                ثبت اصلاحیه
              </ButtonLink>
            ) : null}
          </>
        }
      />

      {sp.finalized === "1" ? (
        <NoticeBanner tone="success" title="ارزیابی نهایی شد">
          نسخه‌ی فرم و مقادیر قفل شدند. اندازه‌گیری‌ها در روند بیمار ثبت شدند.
        </NoticeBanner>
      ) : null}
      {sp.amended === "1" ? (
        <NoticeBanner tone="success" title="اصلاحیه ثبت شد">
          مقدار قبلی در تاریخچه ماند و دلیل اصلاح در ممیزی ثبت شد.
        </NoticeBanner>
      ) : null}

      {draft ? (
        editable ? (
          <>
            <AssessmentSteps current={3} />
            <p className="num rounded-xl bg-brand-50 px-4 py-2.5 text-sm text-brand-900 ring-1 ring-brand-100">
              فرم: {snapshot.nameFa} · نسخه‌ی منتشرشده {toFaDigits(versionNumber)} · پیش‌نویس · ثبت‌کننده: {data.assessorName ?? "—"}
            </p>
            <NoticeBanner title="پیش‌نویس">
              ذخیره‌ی ناقص مجاز است. «صفر» یک مقدار واقعی است؛ اگر اندازه‌گیری نشده، علت را از «بدون مقدار» انتخاب کنید.
            </NoticeBanner>
            <EpisodeGoals episodeId={a.episodeId} goals={goals} canManage={can(ctx, "goal.manage")} track={episode.primaryTrack} measures={goalMeasures} />
            <AssessmentEditor id={a.id} snapshot={snapshot} initial={initialAnswers(data.answers)} canFinalize={can(ctx, "assessment.finalize")} />
          </>
        ) : (
          <AssessmentView snapshot={snapshot} answers={data.answers} />
        )
      ) : (
        <>
          <NoticeBanner title={`نهایی‌شده در ${formatDateTimeFa(a.finalizedAt)}`}>
            این ارزیابی مستقیم ویرایش نمی‌شود. هر اصلاح با دلیل ثبت می‌شود و مقدار قبلی در تاریخچه می‌ماند.
          </NoticeBanner>
          <AssessmentView snapshot={snapshot} answers={data.answers} />
          <Card title="تاریخچه‌ی اصلاحیه‌ها">
            <AmendmentHistory snapshot={snapshot} amendments={data.amendments} />
          </Card>
        </>
      )}
    </div>
  );
}
