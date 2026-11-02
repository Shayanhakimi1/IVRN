import type { Metadata } from "next";
import Link from "next/link";
import { ClinicIllustration, ClipboardIllustration, ReferralIllustration } from "@/ui/illustrations";

export const metadata: Metadata = { title: "ثبت‌نام" };

const CHOICES = [
  {
    href: "/register/organization",
    title: "ثبت مرکز درمانی",
    text: "برای کلینیک یا بیمارستانی که پرونده‌های فیزیوتراپی خود را در سامانه مدیریت می‌کند. پس از تأیید مدیر سامانه فعال می‌شود.",
    art: <ClinicIllustration className="h-24" />,
    bg: "bg-brand-50 hover:ring-brand-200",
  },
  {
    href: "/register/clinician",
    title: "ثبت درمانگر یا فیزیوتراپیست",
    text: "برای دامپزشک یا تراپیستی که در یکی از مراکز ثبت‌شده کار می‌کند (پس از تأیید مدیر همان مرکز)، یا درمانگر سیار و مستقلی که مرکزش در سامانه نیست (بی‌درنگ فعال).",
    art: <ClipboardIllustration className="h-24" />,
    bg: "bg-amber-50 hover:ring-amber-100",
  },
  {
    href: "/register/organization?type=referrer",
    title: "ارجاع بیمار برای فیزیوتراپی",
    text: "برای کلینیک دامپزشکی یا بیمارستانی که فیزیوتراپی ندارد و می‌خواهد بیمارانش را به مراکز فیزیوتراپی ارجاع دهد. درخواست ثبت برای پشتیبانی سامانه فرستاده می‌شود.",
    art: <ReferralIllustration className="h-24" />,
    bg: "bg-info-50 hover:ring-info/25 sm:col-span-2",
  },
];

export default function RegisterChoice() {
  return (
    <div className="pt-2 lg:pt-10">
      <h1 className="text-2xl font-extrabold text-ink">ثبت‌نام</h1>
      <p className="mt-1.5 text-ink-muted">نوع حسابی را که می‌خواهید بسازید انتخاب کنید.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {CHOICES.map((c) => (
          <Link
            key={c.href}
            href={c.href}
            className={`group flex flex-col rounded-[22px] p-6 ring-1 ring-transparent transition-[box-shadow,transform] duration-200 active:scale-[0.99] ${c.bg}`}
          >
            {c.art}
            <h2 className="mt-4 text-lg font-bold text-ink">{c.title}</h2>
            <p className="mt-1.5 text-[15px] leading-7 text-ink-soft">{c.text}</p>
          </Link>
        ))}
      </div>
      <p className="mt-8 text-sm text-ink-muted">
        قبلاً ثبت‌نام کرده‌اید؟{" "}
        <Link href="/login" className="font-semibold text-brand-700 hover:underline">
          ورود
        </Link>
      </p>
    </div>
  );
}
