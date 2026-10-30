import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { getEpisode } from "@/modules/episodes/service";
import { ensureReadyForms } from "@/modules/templates/ready-forms";
import { listTemplates } from "@/modules/templates/service";
import { todayIso, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requireUser } from "@/shared/http/guard";
import { AssessmentSteps } from "@/ui/assessment/steps";
import { NoticeBanner } from "@/ui/banners";
import { ButtonLink, Card, Loading, PageHeader } from "@/ui/components";
import { label } from "@/ui/labels";
import { NewAssessmentForm } from "./new-form";

export const metadata: Metadata = { title: "ارزیابی جدید" };

export default function NewAssessmentPage({ searchParams }: PageProps<"/assessments/new">) {
  return (
    <Suspense fallback={<Loading />}>
      <NewAssessment searchParams={searchParams} />
    </Suspense>
  );
}

async function NewAssessment({ searchParams }: { searchParams: PageProps<"/assessments/new">["searchParams"] }) {
  const ctx = await requireUser();
  const { episodeId } = await searchParams;
  if (typeof episodeId !== "string") redirect("/episodes?status=active");
  if (!can(ctx, "assessment.create")) redirect(`/episodes/${episodeId}`);
  const { episode, patient } = await getEpisode(ctx, episodeId).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR")) notFound();
    throw e;
  });
  // The ready forms are installed and published for the center on first need.
  await ensureReadyForms(ctx);
  // Forms of this episode's track, the shared ones, or any form for a combined episode.
  const templates = (await listTemplates(ctx)).filter(
    (t) => t.latestPublished && (t.trackCode === "common" || episode.primaryTrack === "combined" || t.trackCode === episode.primaryTrack),
  );

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="ارزیابی جدید"
        description={`${patient.name} · دوره ${label("track", episode.primaryTrack)}`}
        crumbs={[
          { href: "/episodes", text: "دوره‌های درمان" },
          { href: `/episodes/${episode.id}`, text: patient.name },
        ]}
      />
      <div className="mb-5">
        <AssessmentSteps current={2} />
      </div>
      {templates.length === 0 ? (
        <NoticeBanner
          tone="waiting"
          title="هنوز فرم منتشرشده‌ای برای این مسیر نیست"
          action={can(ctx, "template.manage") ? { href: "/form-templates", label: "فرم‌ساز" } : undefined}
        >
          مدیر مرکز باید فرم ارزیابی را در فرم‌ساز بسازد و پس از تأیید معیارهای بالینی منتشر کند.
        </NoticeBanner>
      ) : (
        <Card title="مسیر ارزیابی" description="ارزیابی به آخرین نسخه‌ی منتشرشده‌ی فرم وصل می‌شود و با تغییرات بعدی فرم عوض نمی‌شود.">
          <NewAssessmentForm
            episodeId={episode.id}
            today={todayIso()}
            // The form of the episode's own track first; the common form otherwise.
            suggested={(templates.find((t) => t.trackCode === episode.primaryTrack) ?? (templates.length === 1 ? templates[0] : undefined))?.id}
            templates={[...templates]
              .sort((a, b) => Number(b.trackCode === episode.primaryTrack) - Number(a.trackCode === episode.primaryTrack))
              .map((t) => ({
                value: t.id,
                name: t.nameFa,
                track: label("templateTrack", t.trackCode),
                version: toFaDigits(t.latestPublished!.versionNumber),
                description: t.descriptionFa ?? null,
              }))}
          />
        </Card>
      )}
      <div className="mt-4">
        <ButtonLink href={`/episodes/${episode.id}`} variant="secondary">
          بازگشت به دوره
        </ButtonLink>
      </div>
    </div>
  );
}
