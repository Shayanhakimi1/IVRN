import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requirePagePermission } from "@/shared/http/guard";
import { Loading, PageHeader } from "@/ui/components";
import { PatientForm } from "./patient-form";

export const metadata: Metadata = { title: "پذیرش بیمار" };

async function Guarded() {
  await requirePagePermission("patient.write");
  return <PatientForm />;
}

export default function NewPatientPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/patients" className="text-sm text-ink-muted hover:text-ink">
        بازگشت به بیماران
      </Link>
      <div className="mt-3">
        <PageHeader title="پذیرش بیمار جدید" description="مشخصات پایدار حیوان و صاحب آن. تشخیص و اطلاعات جراحی در «دوره درمان» ثبت می‌شود." />
      </div>
      <Suspense fallback={<Loading />}>
        <Guarded />
      </Suspense>
    </div>
  );
}
