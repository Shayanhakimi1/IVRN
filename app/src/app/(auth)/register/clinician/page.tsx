import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getOrganizationDirectory } from "@/modules/organizations/service";
import { Loading } from "@/ui/components";
import { ClinicianRegisterForm } from "./form";

export const metadata: Metadata = { title: "ثبت درمانگر" };

async function FormWithDirectory() {
  const centers = await getOrganizationDirectory();
  return (
    <ClinicianRegisterForm
      centers={centers.map((c) => ({ value: c.id, label: c.city ? `${c.name} (${c.city})` : c.name }))}
    />
  );
}

export default function RegisterClinicianPage() {
  return (
    <div>
      <Link href="/register" className="text-sm text-ink-muted hover:text-ink">
        بازگشت به انتخاب نوع ثبت‌نام
      </Link>
      <h1 className="mt-3 text-2xl font-extrabold text-ink">ثبت درمانگر یا فیزیوتراپیست</h1>
      <p className="mb-8 mt-1.5 text-ink-muted">مشخصات و مدارک شما برای مدیر سامانه فرستاده می‌شود و پس از تأیید او کارتان را شروع می‌کنید. اگر مرکز محل کار را انتخاب کنید، درخواست عضویت برای مدیر آن مرکز هم فرستاده می‌شود. درمانگر سیار یا مستقلی که مرکزش در فهرست نیست، نام مرکز را می‌نویسد و مدیر آن می‌شود.</p>
      <Suspense fallback={<Loading />}>
        <FormWithDirectory />
      </Suspense>
    </div>
  );
}
