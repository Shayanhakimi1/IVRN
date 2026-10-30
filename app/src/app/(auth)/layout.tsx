import Link from "next/link";
import { BrandMark } from "@/ui/illustrations";

/** Auth pages (package «login»): navy brand panel beside a white card. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh bg-surface px-4 py-5 sm:px-7">
      <a href="#main" className="skip-link">
        رفتن به محتوا
      </a>
      <div className="mx-auto grid max-w-280 items-start gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:pt-[8vh]">
        <aside className="relative overflow-hidden rounded-3xl bg-[linear-gradient(145deg,#132b4b,#0e203a)] p-7 text-white sm:p-10 lg:sticky lg:top-5 lg:flex lg:min-h-120 lg:flex-col lg:justify-between">
          <span aria-hidden className="pointer-events-none absolute -bottom-44 -left-24 size-90 rounded-full border border-white/10" />
          <span aria-hidden className="pointer-events-none absolute -bottom-30 -left-10 size-62.5 rounded-full border border-white/10" />
          <Link href="/" className="relative inline-flex items-center gap-2.5 font-extrabold">
            <BrandMark className="size-10" />
            <span className="leading-tight">
              <span className="block text-base">پت فیزیو</span>
              <span className="block text-xs font-normal text-navy-300">توان‌بخشی حیوانات خانگی</span>
            </span>
          </Link>
          <div className="relative mt-8 lg:mt-0">
            <p className="text-2xl font-extrabold leading-[1.6] sm:text-[1.75rem]">
              مدیریت دقیق‌تر روند توان‌بخشی،
              <br />
              در یک پرونده یکپارچه.
            </p>
            <p className="mt-3 max-w-sm text-sm leading-7 text-navy-200">
              پذیرش، نوبت‌دهی، جلسات درمان و پایش روند بهبود سگ‌ها و گربه‌ها در طول زمان.
            </p>
          </div>
          <p className="relative mt-6 hidden text-xs text-navy-300 lg:block">داده‌ی هر مرکز جداست و هر تغییر پرونده در ممیزی ثبت می‌شود.</p>
        </aside>
        <main id="main" className="rounded-[18px] border border-line-soft bg-surface-raised p-6 shadow-soft sm:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
