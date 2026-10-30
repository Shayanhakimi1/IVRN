import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "./components";
import { AlertIcon, CheckCircleIcon, ClockIcon, InfoIcon } from "./icons";
import { WaveBand } from "./illustrations";

// ---------------------------------------------------------------------------
// NoticeBanner — contextual, actionable messages (pending approvals, requests…)
// ---------------------------------------------------------------------------

const NOTICE = {
  info: { box: "bg-info-50 text-ink-soft shadow-[inset_3px_0_0_var(--color-info)]", icon: InfoIcon, iconCls: "text-info" },
  waiting: { box: "bg-amber-50 text-amber-800 shadow-[inset_3px_0_0_var(--color-amber-500)]", icon: ClockIcon, iconCls: "text-amber-500" },
  warning: { box: "bg-warning-50 text-warning shadow-[inset_3px_0_0_var(--color-warning)]", icon: AlertIcon, iconCls: "text-warning" },
  success: { box: "bg-success-50 text-success shadow-[inset_3px_0_0_var(--color-success)]", icon: CheckCircleIcon, iconCls: "text-success" },
} as const;

export function NoticeBanner({
  tone = "info",
  title,
  children,
  action,
}: {
  tone?: keyof typeof NOTICE;
  title: string;
  children?: ReactNode;
  action?: { href: string; label: string };
}) {
  const t = NOTICE[tone];
  const Icon = t.icon;
  return (
    <div role="status" className={`notice-in flex flex-wrap items-start gap-3 rounded-2xl px-4 py-3.5 sm:items-center ${t.box}`}>
      <Icon className={`mt-0.5 size-5 shrink-0 sm:mt-0 ${t.iconCls}`} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {children ? <div className="text-sm opacity-90">{children}</div> : null}
      </div>
      {action ? (
        <Link href={action.href} className="btn btn-secondary min-h-10 text-sm max-sm:w-full">
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PromoBanner — an illustrated call to action
// ---------------------------------------------------------------------------

export function PromoBanner({
  title,
  children,
  illustration,
  action,
  tone = "brand",
  className = "",
}: {
  title: string;
  children: ReactNode;
  illustration: ReactNode;
  action?: { href: string; label: string };
  tone?: "brand" | "amber" | "plain";
  className?: string;
}) {
  const bg = {
    brand: "bg-brand-50",
    amber: "bg-amber-50",
    plain: "bg-surface-raised shadow-soft",
  }[tone];
  return (
    <section className={`relative flex flex-col gap-5 overflow-hidden rounded-[22px] p-6 sm:flex-row sm:items-center sm:p-8 ${bg} ${className}`}>
      <div className="relative z-10 flex-1">
        <h2 className="text-xl font-bold text-ink">{title}</h2>
        <div className="mt-2 max-w-prose text-[15px] leading-8 text-ink-soft">{children}</div>
        {action ? (
          <Link href={action.href} className="btn btn-primary mt-5">
            {action.label}
          </Link>
        ) : null}
      </div>
      <div className="relative z-10 w-40 shrink-0 self-center sm:w-48">{illustration}</div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// WelcomeBanner — the dashboard header: greeting, date, center, key numbers
// ---------------------------------------------------------------------------

export function WelcomeBanner({
  greeting,
  subtitle,
  meta,
  stats,
  actions,
}: {
  greeting: string;
  subtitle?: ReactNode;
  meta?: ReactNode;
  stats?: { label: string; value: string; hint?: string }[];
  actions?: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden rounded-[24px] bg-brand-700 text-white shadow-lift">
      <div
        aria-hidden
        className="absolute inset-0 opacity-90"
        style={{
          background:
            "radial-gradient(120% 140% at 0% 0%, rgb(26 140 133 / 0.55) 0%, transparent 55%), radial-gradient(90% 120% at 100% 100%, rgb(7 54 52 / 0.9) 0%, transparent 60%)",
        }}
      />
      <WaveBand tone="dark" className="absolute inset-x-0 bottom-0 h-16 w-full" />
      <div className="relative flex flex-col gap-6 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="reveal">
          {meta ? <div className="mb-2 text-sm text-brand-100">{meta}</div> : null}
          <h1 className="text-2xl font-extrabold sm:text-[1.75rem]">{greeting}</h1>
          {subtitle ? <div className="mt-1.5 max-w-xl text-[15px] text-brand-100">{subtitle}</div> : null}
          {actions ? <div className="mt-5 flex flex-wrap gap-2">{actions}</div> : null}
        </div>
        {stats && stats.length ? (
          <dl className="grid grid-cols-2 gap-3 sm:flex lg:min-w-104">
            {stats.map((s, i) => (
              <div
                key={s.label}
                className="reveal rounded-2xl bg-white/[0.08] px-4 py-3 ring-1 ring-white/15 backdrop-blur-sm sm:min-w-28 sm:flex-1"
                style={{ ["--i" as string]: i + 1 }}
              >
                <dt className="text-xs text-brand-100">{s.label}</dt>
                <dd className="num mt-1 text-2xl font-extrabold">{s.value}</dd>
                {s.hint ? <dd className="text-xs text-brand-200">{s.hint}</dd> : null}
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// SectionBanner — header band for the main sections (patients, members, …)
// ---------------------------------------------------------------------------

export function SectionBanner({
  title,
  description,
  actions,
  crumbs,
}: {
  title: string;
  description?: string;
  /** Kept for call-site compatibility; the package page header has no icon. */
  icon?: ReactNode;
  actions?: ReactNode;
  crumbs?: { href: string; text: string }[];
}) {
  return <PageHeader title={title} description={description} actions={actions} crumbs={crumbs} />;
}
