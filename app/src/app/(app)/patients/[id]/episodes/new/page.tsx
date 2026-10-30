import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { listClinicians } from "@/modules/episodes/service";
import { listFacilities } from "@/modules/organizations/service";
import { getPatient } from "@/modules/patients/service";
import { todayIso } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requirePagePermission } from "@/shared/http/guard";
import { Loading, PageHeader } from "@/ui/components";
import { EpisodeForm } from "./episode-form";

export const metadata: Metadata = { title: "دوره درمان جدید" };

export default function NewEpisodePage({ params }: PageProps<"/patients/[id]/episodes/new">) {
  return (
    <Suspense fallback={<Loading />}>
      <NewEpisode params={params} />
    </Suspense>
  );
}

async function NewEpisode({ params }: { params: PageProps<"/patients/[id]/episodes/new">["params"] }) {
  const ctx = await requirePagePermission("episode.manage");
  const { id } = await params;
  const patient = await getPatient(ctx, id).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR")) notFound();
    throw e;
  });
  const [clinicians, facilities] = await Promise.all([listClinicians(ctx), listFacilities(ctx)]);
  const accessible = facilities.filter(
    (f) => f.status === "active" && (ctx.facilityIds === "all" || ctx.facilityIds.includes(f.id)),
  );
  return (
    <div className="mx-auto max-w-4xl">
      <Link href={`/patients/${id}`} className="text-sm text-ink-muted hover:text-ink">
        بازگشت به پرونده {patient.name}
      </Link>
      <div className="mt-3">
        <PageHeader title={`دوره درمان جدید برای ${patient.name}`} description="هر مراجعه برای یک مشکل مشخص، یک دوره درمان جداست." />
      </div>
      <EpisodeForm
        patientId={id}
        today={todayIso()}
        currentUserId={ctx.roleCode === "clinician" ? ctx.userId : undefined}
        clinicians={clinicians.map((c) => ({ value: c.id, label: c.fullName }))}
        facilities={accessible.map((f) => ({ value: f.id, label: f.name }))}
      />
    </div>
  );
}
