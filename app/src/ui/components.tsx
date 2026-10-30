import Link from "next/link";
import type { ReactNode } from "react";
import { PawIcon } from "./icons";
import { PawTrailIllustration } from "./illustrations";

/**
 * Page header (package «heading»): eyebrow or breadcrumb, title, one-line description,
 * one primary action and at most two secondary ones.
 */
export function PageHeader({
  title,
  description,
  actions,
  crumbs,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Breadcrumb for deeper pages; the last item is the current page and is not linked. */
  crumbs?: { href: string; text: string }[];
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        {crumbs && crumbs.length ? (
          <nav aria-label="مسیر صفحه" className="mb-1 text-xs text-ink-muted">
            <ol className="flex flex-wrap items-center gap-1.5">
              {crumbs.map((c) => (
                <li key={c.href} className="flex items-center gap-1.5">
                  <Link href={c.href} className="font-semibold text-brand-700 hover:underline">
                    {c.text}
                  </Link>
                  <span aria-hidden className="text-ink-faint">
                    ‹
                  </span>
                </li>
              ))}
              <li aria-current="page">{title}</li>
            </ol>
          </nav>
        ) : (
          <p className="eyebrow mb-1">سامانه مدیریت توان‌بخشی</p>
        )}
        <h1 className="text-[1.45rem] font-extrabold leading-snug text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-3xl text-sm text-ink-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** KPI card: label, value and a short factual note — never an unsourced claim. */
export function KpiCard({
  label,
  value,
  hint,
  icon,
  tone = "green",
  href,
}: {
  label: string;
  value: number | string | null;
  hint?: ReactNode;
  icon: ReactNode;
  tone?: "green" | "blue" | "amber" | "purple";
  href?: string;
}) {
  // Approved prototype «stat»: label, big value and a colored note beside a soft square icon.
  const tones = {
    green: { icon: "bg-[#e8f7f3] text-[#21a391]", note: "text-[#168674]" },
    blue: { icon: "bg-[#eaf3fa] text-[#285d82]", note: "text-[#168674]" },
    amber: { icon: "bg-[#fff4e6] text-[#e5a04e]", note: "text-[#ae6c20]" },
    purple: { icon: "bg-[#f0edfa] text-[#8a78c4]", note: "text-[#168674]" },
  } as const;
  const body = (
    <>
      <div className="min-w-0 flex-1">
        <p className="text-xs leading-5 text-ink-muted">{label}</p>
        {/* Long values (a rial amount) step down a size and may wrap instead of being cut off. */}
        <p className={`num mt-0.5 font-extrabold leading-tight text-ink ${typeof value === "string" && value.length > 11 ? "text-xl sm:text-[1.3rem]" : "text-2xl sm:text-[1.65rem]"}`}>
          {value === null ? <span className="text-base font-semibold text-ink-faint">بدون دسترسی</span> : typeof value === "number" ? value.toLocaleString("fa-IR") : value}
        </p>
        {hint ? <p className={`mt-1 text-xs leading-5 ${tones[tone].note}`}>{hint}</p> : null}
      </div>
      {/* On a phone two cards share a row: the icon gives its room to the label and the number. */}
      <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-[13px] max-sm:hidden [&>svg]:size-5 ${tones[tone].icon}`}>
        {icon}
      </span>
    </>
  );
  const cls = "flex items-center justify-between gap-3 rounded-[15px] border border-line-soft bg-surface-raised px-4 py-4 shadow-soft sm:px-4.5";
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:border-brand-200`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Surface for a group of related content. Elevation only where it signals hierarchy. */
export function Card({
  title,
  description,
  children,
  actions,
  className = "",
  id,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
  /** Anchor for in-page links (e.g. /episodes/x#billing). */
  id?: string;
}) {
  return (
    <section id={id} className={`min-w-0 scroll-mt-24 rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6 ${className}`}>
      {title || actions ? (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title ? <h2 className="text-[15px] font-extrabold text-ink">{title}</h2> : null}
            {description ? <p className="mt-0.5 text-xs text-ink-muted">{description}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

const BADGE_TONES = {
  neutral: "bg-surface-sunk text-ink-soft",
  green: "bg-success-50 text-success",
  amber: "bg-amber-50 text-amber-800",
  red: "bg-danger-50 text-danger",
  blue: "bg-info-50 text-info",
  purple: "bg-purple-50 text-purple",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof BADGE_TONES; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[7px] px-2 py-0.5 text-xs font-bold ${BADGE_TONES[tone]}`}>
      {children}
    </span>
  );
}

/** Status badge with a leading dot; the dot pulses only for states that wait on someone. */
export function StatusBadge({ tone, children, live = false }: { tone: keyof typeof BADGE_TONES; children: ReactNode; live?: boolean }) {
  return (
    <Badge tone={tone}>
      <span aria-hidden className={`size-1.5 rounded-full bg-current ${live ? "pulse-dot" : ""}`} />
      {children}
    </Badge>
  );
}

export function ButtonLink({
  href,
  children,
  variant = "primary",
  icon,
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "on-dark" | "outline-on-dark";
  icon?: ReactNode;
}) {
  return (
    <Link href={href} className={`btn btn-${variant}`}>
      {icon}
      {children}
    </Link>
  );
}

export function EmptyState({ title, children, action }: { title?: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[15px] border border-dashed border-line px-6 py-10 text-center">
      <PawTrailIllustration className="mb-3 h-12 w-40" />
      {title ? <p className="font-semibold text-ink">{title}</p> : null}
      {children ? <p className="mt-1 max-w-md text-sm text-ink-muted">{children}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** Skeleton shaped like the content that is loading. */
export function Loading({ rows = 4 }: { rows?: number; text?: string }) {
  return (
    <div role="status" aria-label="در حال بارگذاری" className="space-y-4">
      <div className="skeleton h-16 w-72 rounded-[12px]" />
      <div className="space-y-3 rounded-[15px] border border-line-soft bg-surface-raised p-6 shadow-soft">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="skeleton h-5" style={{ width: `${92 - i * 11}%` }} />
        ))}
      </div>
    </div>
  );
}

export function DefinitionList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((i) => (
        <div key={i.label} className="border-s-2 border-line-soft ps-3">
          <dt className="text-xs text-ink-muted">{i.label}</dt>
          <dd className="mt-0.5 text-[15px] text-ink">{i.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-[40rem] text-right text-sm">
        <thead className="bg-[#fafbfd] text-xs text-ink-muted">
          <tr className="border-y border-line-soft">
            {head.map((h, i) => (
              <th key={`${h}-${i}`} scope="col" className="whitespace-nowrap px-5 py-3 font-bold first:ps-5 sm:px-6">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">{children}</tbody>
      </table>
    </div>
  );
}

export const Td = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <td className={`px-5 py-3 align-middle sm:px-6 ${className}`}>{children}</td>
);

/** Table row that is hoverable; the main link inside carries the navigation. */
export const Tr = ({ children }: { children: ReactNode }) => (
  <tr className="transition-colors duration-150 hover:bg-[#f8fcfa]">{children}</tr>
);

/** Small species tile used next to a patient's name in lists. */
export function PetAvatar({ species, size = "md" }: { species: string | null | undefined; size?: "md" | "lg" }) {
  const tone = species === "dog" ? "bg-info-50 text-info" : species === "cat" ? "bg-purple-50 text-purple" : "bg-surface-sunk text-ink-muted";
  const dim = size === "lg" ? "size-16 rounded-[19px]" : "size-9 rounded-[11px]";
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center ${dim} ${tone}`}>
      <PawIcon className={size === "lg" ? "size-8" : "size-4.5"} />
    </span>
  );
}
