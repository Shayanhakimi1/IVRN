import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OrganizationRegisterForm } from "./form";

export const metadata: Metadata = { title: "ثبت مرکز درمانی" };

async function Content({ searchParams }: { searchParams: PageProps<"/register/organization">["searchParams"] }) {
  const referrer = (await searchParams).type === "referrer";
  return (
    <>
      <h1 className="mt-3 text-2xl font-extrabold text-ink">{referrer ? "ثبت کلینیک یا بیمارستان ارجاع‌دهنده" : "ثبت مرکز درمانی"}</h1>
      <p className="mb-8 mt-1.5 text-ink-muted">
        {referrer
          ? "درخواست برای پشتیبانی سامانه فرستاده می‌شود. پس از تأیید، با حساب مدیر مرکز وارد شوید، برای جراحان و همکاران حساب «ارجاع‌دهنده» بسازید و بیماران را برای فیزیوتراپی ارجاع دهید."
          : "پس از ثبت، مرکز تا تأیید مدیر سامانه در انتظار می‌ماند و بعد از آن فعال می‌شود."}
      </p>
      <OrganizationRegisterForm referrer={referrer} />
    </>
  );
}

export default function RegisterOrganizationPage({ searchParams }: PageProps<"/register/organization">) {
  return (
    <div>
      <Link href="/register" className="text-sm text-ink-muted hover:text-ink">
        بازگشت به انتخاب نوع ثبت‌نام
      </Link>
      <Suspense fallback={<div className="skeleton mt-3 h-96 w-full rounded-[20px]" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
