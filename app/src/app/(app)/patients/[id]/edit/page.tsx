import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { getPatient } from "@/modules/patients/service";
import { isAppError } from "@/shared/errors/app-error";
import { requireUser } from "@/shared/http/guard";
import { Card, Loading, PageHeader } from "@/ui/components";
import { PatientEditForm } from "./edit-form";

export const metadata: Metadata = { title: "ویرایش پرونده بیمار" };

export default function EditPatientPage({ params }: PageProps<"/patients/[id]/edit">) {
  return (
    <Suspense fallback={<Loading />}>
      <EditPatient params={params} />
    </Suspense>
  );
}

async function EditPatient({ params }: { params: PageProps<"/patients/[id]/edit">["params"] }) {
  const ctx = await requireUser();
  const { id } = await params;
  if (!can(ctx, "patient.write")) redirect(`/patients/${id}`);
  const patient = await getPatient(ctx, id).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR")) notFound();
    throw e;
  });
  const primary = can(ctx, "owner.write") ? (patient.owners.find((o) => o.isPrimary) ?? patient.owners[0] ?? null) : null;

  return (
    <div>
      <PageHeader
        title="ویرایش پرونده بیمار"
        description="اطلاعات پایدار حیوان و سرپرست اصلی. سوابق دوره‌ها و جلسه‌ها دست نمی‌خورد."
        crumbs={[
          { href: "/patients", text: "پرونده بیماران" },
          { href: `/patients/${id}`, text: patient.name },
        ]}
      />
      <Card>
        <PatientEditForm
          patientId={id}
          ownerId={primary?.id ?? null}
          defaults={{
            patient: {
              name: patient.name,
              speciesCode: patient.speciesCode,
              speciesOther: patient.speciesOther,
              sexCode: patient.sexCode,
              birthDate: patient.birthDate,
              breed: patient.breed,
              estimatedAgeMonths: patient.estimatedAgeMonths,
              neuterStatus: patient.neuterStatus,
            },
            owner: primary
              ? { fullName: primary.fullName, phone: primary.phone, mobile: primary.mobile, address: primary.address }
              : null,
          }}
        />
      </Card>
    </div>
  );
}
