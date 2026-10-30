import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getAssessment } from "@/modules/assessments/service";
import { can } from "@/modules/auth/context";
import { toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requireUser } from "@/shared/http/guard";
import { AmendmentEditor } from "@/ui/assessment/editors";
import { Loading, PageHeader } from "@/ui/components";
import { label } from "@/ui/labels";
import { initialAnswers } from "../initial";

export const metadata: Metadata = { title: "اصلاحیه ارزیابی" };

export default function AmendPage({ params }: PageProps<"/assessments/[id]/amend">) {
  return (
    <Suspense fallback={<Loading />}>
      <Amend params={params} />
    </Suspense>
  );
}

async function Amend({ params }: { params: PageProps<"/assessments/[id]/amend">["params"] }) {
  const ctx = await requireUser();
  const { id } = await params;
  if (!can(ctx, "assessment.amend")) redirect(`/assessments/${id}`);
  const data = await getAssessment(ctx, id).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR")) notFound();
    throw e;
  });
  if (data.assessment.status !== "finalized") redirect(`/assessments/${id}`);

  return (
    <div className="space-y-5">
      <PageHeader
        title="ثبت اصلاحیه ارزیابی"
        description={`${label("assessmentKind", data.assessment.kind)} · ${data.episode.patientName} · ${data.snapshot.nameFa} نسخه ${toFaDigits(data.versionNumber)}. فقط مقدارهایی که تغییر می‌دهید ثبت می‌شوند.`}
        crumbs={[
          { href: "/assessments", text: "ارزیابی‌های بالینی" },
          { href: `/assessments/${id}`, text: "ارزیابی" },
        ]}
      />
      <AmendmentEditor id={id} snapshot={data.snapshot} initial={initialAnswers(data.answers)} />
    </div>
  );
}
