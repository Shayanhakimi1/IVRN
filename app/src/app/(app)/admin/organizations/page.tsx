import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listOrganizationsForReview } from "@/modules/organizations/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { SectionBanner } from "@/ui/banners";
import { Badge, EmptyState, Loading, StatusBadge } from "@/ui/components";
import { CreateAccountForm } from "@/ui/create-account-form";
import { BuildingIcon, SearchIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { ResetLinkButton } from "@/ui/reset-link";
import { OrganizationDecisionForm } from "./decision-form";

export const metadata: Metadata = { title: "تأیید مراکز" };

export default function AdminOrganizationsPage({ searchParams }: PageProps<"/admin/organizations">) {
  return (
    <Suspense fallback={<Loading />}>
      <Review searchParams={searchParams} />
    </Suspense>
  );
}

const TABS = [
  { value: "pending", text: "در انتظار" },
  { value: "approved", text: "تأییدشده" },
  { value: "rejected", text: "ردشده" },
  { value: "suspended", text: "تعلیق‌شده" },
] as const;

const TONE = { pending: "amber", approved: "green", rejected: "red", suspended: "neutral" } as const;

async function Review({ searchParams }: { searchParams: PageProps<"/admin/organizations">["searchParams"] }) {
  const ctx = await requirePagePermission("platform.org.approve");
  const sp = await searchParams;
  const status = TABS.some((t) => t.value === sp.status) ? (sp.status as string) : "pending";
  const result = await listOrganizationsForReview(ctx, status, { q: typeof sp.q === "string" ? sp.q : undefined, page: typeof sp.page === "string" ? sp.page : undefined });
  const orgs = result.items;
  const pageHref = (page: number) => `?${new URLSearchParams({ status, ...(result.q ? { q: result.q } : {}), ...(page > 1 ? { page: String(page) } : {}) })}`;

  return (
    <div className="space-y-6">
      <SectionBanner
        title="تأیید مراکز درمانی"
        description="مرکز تا تأیید نشود، کاربرانش به پرونده‌ها دسترسی ندارند."
        icon={<BuildingIcon className="size-6" />}
      />
      <nav aria-label="وضعیت مراکز" className="flex gap-1 overflow-x-auto rounded-2xl bg-surface-raised p-1 shadow-soft sm:inline-flex">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={`?status=${t.value}`}
            aria-current={t.value === status ? "page" : undefined}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition-colors duration-150 ${
              t.value === status ? "bg-brand-600 text-white" : "text-ink-muted hover:bg-surface-sunk hover:text-ink"
            }`}
          >
            {t.text}
          </Link>
        ))}
      </nav>
      <form role="search" className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="status" value={status} />
        <label className="relative min-w-64 flex-1 sm:max-w-md">
          <span className="sr-only">جست‌وجوی مرکز</span>
          <SearchIcon className="pointer-events-none absolute inset-s-3 top-1/2 size-4.5 -translate-y-1/2 text-ink-faint" />
          <input
            name="q"
            defaultValue={result.q}
            placeholder="نام مرکز، شهر، نام یا موبایل مدیر"
            className="w-full rounded-[10px] border border-line-control bg-white py-2.5 ps-10 pe-3 text-[15px] outline-none focus:border-brand-600 focus:ring-4 focus:ring-brand-600/12"
          />
        </label>
        <button className="btn btn-secondary">جست‌وجو</button>
        <span className="num text-sm text-ink-muted">{toFaDigits(result.total)} مرکز</span>
      </form>
      {orgs.length === 0 ? (
        <EmptyState title={result.q ? "مرکزی با این مشخصات پیدا نشد" : "موردی در این فهرست نیست"} />
      ) : (
        <div className="space-y-4">
          {orgs.map((o) => (
            <article key={o.id} className="rounded-[20px] bg-surface-raised p-5 shadow-soft sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-ink">
                    {o.name}
                    {o.registeredByClinician ? (
                      <Badge tone="amber">ثبت درمانگر سیار یا مستقل</Badge>
                    ) : (
                      <Badge tone={o.acceptsReferrals ? "green" : "purple"}>{o.acceptsReferrals ? "مرکز فیزیوتراپی" : "فقط ارجاع‌دهنده"}</Badge>
                    )}
                  </h2>
                  <p className="text-sm text-ink-muted">
                    {[o.province, o.city].filter(Boolean).join("، ") || "بدون نشانی"} · ثبت {formatDateTimeFa(o.createdAt)}
                  </p>
                </div>
                <StatusBadge tone={TONE[o.approvalStatus as keyof typeof TONE] ?? "neutral"} live={o.approvalStatus === "pending"}>
                  {label("approval", o.approvalStatus)}
                </StatusBadge>
              </div>
              <dl className="my-5 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-xs text-ink-muted">مدیر مرکز</dt>
                  <dd className="text-ink">{o.adminName ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">موبایل مدیر</dt>
                  <dd className="ltr num text-ink">{o.adminMobile ? toFaDigits(o.adminMobile) : "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">پروانه</dt>
                  <dd className="text-ink">{label("licenseStatus", o.licenseStatus)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">زمینه فعالیت</dt>
                  <dd className="text-ink">{o.activityAreas.map((a) => label("activityArea", a)).join("، ")}</dd>
                </div>
              </dl>
              <OrganizationDecisionForm organizationId={o.id} status={o.approvalStatus} />
              {o.adminUserId && o.approvalStatus === "approved" ? (
                <div className="mt-3">
                  <ResetLinkButton userId={o.adminUserId} label="لینک بازنشانی رمز مدیر مرکز" />
                </div>
              ) : null}
              {o.approvalStatus === "approved" ? (
                <details className="mt-3 rounded-2xl bg-surface p-1 ring-1 ring-line-soft">
                  <summary className="cursor-pointer rounded-xl px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-surface-sunk">ساخت حساب برای این مرکز</summary>
                  <div className="px-3 pb-3 pt-2">
                    <CreateAccountForm organizationId={o.id} />
                  </div>
                </details>
              ) : null}
            </article>
          ))}
        </div>
      )}
      {result.pages > 1 ? (
        <nav aria-label="صفحه‌های فهرست" className="flex flex-wrap items-center justify-center gap-2">
          {result.page > 1 ? (
            <Link href={pageHref(result.page - 1)} className="btn btn-secondary">
              صفحه‌ی قبل
            </Link>
          ) : null}
          <span className="num text-sm text-ink-muted">
            صفحه‌ی {toFaDigits(result.page)} از {toFaDigits(result.pages)}
          </span>
          {result.page < result.pages ? (
            <Link href={pageHref(result.page + 1)} className="btn btn-secondary">
              صفحه‌ی بعد
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
