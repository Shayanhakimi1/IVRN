import { existsSync } from "node:fs";
import path from "node:path";
import Image from "next/image";
import Link from "next/link";
import { PromoBanner } from "@/ui/banners";
import { CalendarIcon, ChartIcon, PawIcon, PulseIcon, ReceiptIcon, ReferralIcon, ShieldIcon } from "@/ui/icons";
import { BalanceBallDogIllustration, BrandMark, ClinicIllustration, ClipboardIllustration, ReferralIllustration } from "@/ui/illustrations";
import { RevealBoot, ScrollReveal } from "@/ui/scroll-reveal";

/** The hero photo (public/hero.webp); without it the hero shows the illustration. */
const HERO_PHOTO = ["hero.webp", "hero.jpg", "hero.png"].map((f) => `/${f}`).find((f) => existsSync(path.join(process.cwd(), "public", f)));

/** What the product does — each item is a shipped feature, not a promise. */
const FEATURES = [
  { title: "پرونده کامل بیمار", icon: PawIcon },
  { title: "نوبت‌دهی و ثبت جلسات درمانی به‌همراه مدالیته‌های موجود", icon: CalendarIcon },
  { title: "قابلیت ارجاع از مراکز دیگر", icon: ReferralIcon },
  { title: "ارسال صورت‌حساب برای سرپرست بیمار", icon: ReceiptIcon },
  { title: "پایش و ارزیابی روند درمان", icon: ChartIcon },
  { title: "امنیت اطلاعات", icon: ShieldIcon },
];

/** The path of one rehabilitation case — a real sequence, so it is numbered. */
const CASE_PATH = [
  { title: "پذیرش", text: "مشخصات حیوان و سرپرست، عضو هدف و سابقه‌ی جراحی.", icon: PawIcon },
  { title: "تعیین وقت", text: "انتخاب تاریخ، ساعت و سرویس، با نمایش وقت‌های ثبت‌شده‌ی همان روز.", icon: CalendarIcon },
  { title: "جلسه‌های درمان", text: "ثبت خدمات، ارزیابی پیشرفت، تحمل و پاسخ بیمار در هر جلسه.", icon: PulseIcon },
  { title: "پیگیری تا ترخیص", text: "تمرین در منزل، روند جلسه‌ها و ترخیص دوره درمان.", icon: ChartIcon },
];

function HeroText() {
  return (
    <div className="max-w-xl">
      <h1 className="reveal text-[2.1rem] font-black leading-[1.4] text-ink sm:text-5xl sm:leading-[1.3]" style={{ ["--i" as string]: 1 }}>
        سامانه مدیریت هوشمند
        <br />
        فیزیوتراپی حیوانات خانگی
      </h1>
      <p className="reveal mt-5 max-w-136 text-lg leading-9 text-ink-soft" style={{ ["--i" as string]: 2 }}>
        از ارجاع تا پذیرش
      </p>
      <div className="reveal mt-8 flex flex-wrap gap-3" style={{ ["--i" as string]: 3 }}>
        <Link href="/register/organization" className="btn btn-primary min-h-12 px-6 text-base">
          ثبت مرکز درمانی
        </Link>
        <Link href="/register/clinician" className="btn btn-secondary min-h-12 px-6 text-base">
          ثبت‌نام درمانگر
        </Link>
        <Link href="/login" className="btn btn-secondary min-h-12 px-6 text-base">
          ورود
        </Link>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="min-h-dvh overflow-x-clip bg-surface">
      <RevealBoot />
      <ScrollReveal />
      <a href="#main" className="skip-link">
        رفتن به محتوا
      </a>

      <header className="sticky top-0 z-20 border-b border-line-soft bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark className="size-9" />
            <span className="leading-tight">
              <span className="block font-extrabold text-ink">پت فیزیو</span>
              <span className="block text-[11px] text-ink-muted">توان‌بخشی حیوانات خانگی</span>
            </span>
          </Link>
          <nav aria-label="بخش‌های صفحه" className="hidden items-center gap-6 text-sm font-medium text-ink-soft md:flex">
            <a href="#features" className="hover:text-ink">
              ویژگی‌ها
            </a>
            <a href="#path" className="hover:text-ink">
              مسیر درمان
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className="btn btn-secondary min-h-10">
              ورود
            </Link>
            <Link href="/register/organization" className="btn btn-primary hidden min-h-10 sm:inline-flex">
              ثبت مرکز درمانی
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero */}
        {HERO_PHOTO ? (
          // Text and photo side by side: in right-to-left the text takes the right column and the
          // photo the left. On phones the photo comes first, above the text. It floats gently in place.
          <section className="relative isolate overflow-hidden">
            <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-5 pb-12 pt-8 lg:min-h-[min(38rem,calc(100dvh-4rem))] lg:grid-cols-[1fr_1.1fr] lg:gap-12 lg:pb-16 lg:pt-12">
              <HeroText />
              <div className="relative order-first lg:order-none">
                <div aria-hidden className="hero-shadow absolute inset-x-[12%] -bottom-3 h-8 rounded-[50%] bg-navy-950/25 blur-xl" />
                <div className="hero-float relative aspect-[3/2] overflow-hidden rounded-[28px] shadow-lift">
                  <Image
                    src={HERO_PHOTO}
                    alt="سگ در تردمیل آبی و گربه روی بالشتک تعادل، کنار توپ و حلقه‌ی تمرین"
                    fill
                    priority
                    sizes="(min-width: 1152px) 600px, (min-width: 1024px) 52vw, 100vw"
                    className="object-cover"
                  />
                </div>
              </div>
            </div>
          </section>
        ) : (
          <section className="relative">
            <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-14 pt-10 lg:grid-cols-[1.05fr_1fr] lg:pb-16 lg:pt-16">
              <HeroText />
              <BalanceBallDogIllustration className="mx-auto w-full max-w-136" />
            </div>
          </section>
        )}

        {/* Feature row */}
        <section id="features" aria-labelledby="features-title" className="mx-auto max-w-6xl scroll-mt-20 px-5 pb-16">
          <h2 id="features-title" className="sr-only">
            ویژگی‌ها
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => {
              const Icon = f.icon;
              const tone = i === 0 ? "border-brand-100 bg-brand-50" : i === 3 ? "border-info/15 bg-info-50" : "border-line-soft bg-white";
              return (
                <li
                  key={f.title}
                  data-reveal="pop"
                  style={{ ["--d" as string]: i % 3 }}
                  className={`flex items-center gap-4 rounded-[18px] border p-5 shadow-soft ${tone}`}
                >
                  <span
                    className={`grid size-12 shrink-0 place-items-center rounded-[13px] ${i === 3 ? "bg-white text-info" : i === 0 ? "bg-white text-brand-600" : "bg-brand-50 text-brand-600"}`}
                  >
                    <Icon className="size-6" />
                  </span>
                  <h3 className="font-extrabold leading-7 text-ink">{f.title}</h3>
                </li>
              );
            })}
          </ul>
        </section>

        {/* The path of a case */}
        <section id="path" className="scroll-mt-20 border-y border-line-soft bg-white">
          <div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
            <div data-reveal className="max-w-2xl">
              <p className="eyebrow">مسیر درمان</p>
              <h2 className="mt-1 text-2xl font-extrabold text-ink sm:text-3xl">از پذیرش تا درمان در یک دوره مشخص</h2>
            </div>
            <ol className="relative mt-12 grid gap-8 md:grid-cols-4 md:gap-6">
              <span
                aria-hidden
                data-reveal="line"
                className="absolute inset-x-6 top-6 hidden h-0.5 bg-linear-to-l from-brand-200 via-brand-200 to-amber-400 md:block"
              />
              {CASE_PATH.map((step, i) => {
                const Icon = step.icon;
                return (
                  <li key={step.title} data-reveal style={{ ["--d" as string]: i + 1 }} className="relative flex gap-4 md:block">
                    <span className="relative z-10 grid size-12 shrink-0 place-items-center rounded-2xl bg-white text-brand-600 shadow-soft ring-1 ring-brand-100">
                      <Icon className="size-6" />
                    </span>
                    <div className="md:mt-5">
                      <h3 className="text-lg font-bold text-ink">{step.title}</h3>
                      <p className="mt-1 text-[15px] leading-7 text-ink-muted">{step.text}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Audience banners — different weights on purpose */}
        <section className="mx-auto grid max-w-6xl gap-5 px-5 py-16 lg:grid-cols-2 lg:py-20">
          <div data-reveal="right" className="flex">
            <PromoBanner
              className="w-full"
              title="مرکز درمانی هستید؟"
              illustration={<ClinicIllustration className="w-full" />}
              action={{ href: "/register/organization", label: "ثبت مرکز درمانی" }}
            >
              اطلاعات اولیه‌ی کلینیک یا بیمارستان خود را ثبت کنید. پس از تأیید سامانه، درمانگران فیزیوتراپی هم می‌توانند در این بخش تعریف شوند.
            </PromoBanner>
          </div>
          <div data-reveal="left" style={{ ["--d" as string]: 1 }} className="flex">
            <PromoBanner
              className="w-full"
              tone="amber"
              title="درمانگر یا فیزیوتراپیست مستقل هستید؟"
              illustration={<ClipboardIllustration className="w-full" />}
              action={{ href: "/register/clinician", label: "ثبت‌نام درمانگر" }}
            >
              اطلاعات پایه‌ی خود را ثبت و محل درمانی خود را انتخاب کنید.
            </PromoBanner>
          </div>
          <div data-reveal className="flex lg:col-span-2">
            <PromoBanner
              tone="plain"
              className="w-full"
              title="مرکز درمانی هستید که بیمار فیزیوتراپی ارجاع می‌دهد؟"
              illustration={<ReferralIllustration className="w-full" />}
              action={{ href: "/register/organization?type=referrer", label: "درخواست ثبت ارجاع‌دهنده" }}
            >
              اگر می‌خواهید بیماری را ارجاع دهید، ابتدا اطلاعات مرکز خود را ثبت کنید. پس از تأیید پشتیبان سامانه می‌توانید پرونده‌ی بیمار خود را با عکس‌های
              تشخیصی رادیولوژی برای مرکز مربوطه ارجاع دهید.
            </PromoBanner>
          </div>
        </section>
      </main>

      <footer className="border-t border-line-soft bg-white">
        <div data-reveal className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-ink-muted">
          <span className="flex items-center gap-2">
            <BrandMark className="size-6" />
            پت فیزیو · سامانه مدیریت فیزیوتراپی حیوانات خانگی
          </span>
          <span className="flex items-center gap-4">
            <Link href="/login" className="hover:text-ink">
              ورود
            </Link>
            <Link href="/register" className="hover:text-ink">
              ثبت‌نام
            </Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
