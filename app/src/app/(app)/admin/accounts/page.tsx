import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { countPendingClinicians, listAccounts, type AccountView } from "@/modules/accounts/service";
import { listAccountDocuments } from "@/modules/files/service";
import { formatDateTimeFa, formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { SectionBanner } from "@/ui/banners";
import { Badge, EmptyState, Loading, StatusBadge } from "@/ui/components";
import { DocumentList } from "@/ui/documents";
import { SearchIcon, UsersIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { ClinicianDecisionForm } from "./decision-form";
import { AccountManageForm } from "./manage-form";

export const metadata: Metadata = { title: "حساب‌ها" };

export default function AdminAccountsPage({ searchParams }: PageProps<"/admin/accounts">) {
  return (
    <Suspense fallback={<Loading />}>
      <Accounts searchParams={searchParams} />
    </Suspense>
  );
}

const TABS: { value: AccountView; text: string }[] = [
  { value: "pending", text: "درمانگران در انتظار تأیید" },
  { value: "clinicians", text: "درمانگران" },
  { value: "mobile", text: "درمانگران سیار" },
  { value: "centers", text: "مراکز فیزیوتراپی" },
  { value: "referring", text: "مراکز ارجاع‌دهنده" },
  { value: "users", text: "همه‌ی کاربران" },
];

const TONE = { pending: "amber", approved: "green", rejected: "red", suspended: "neutral" } as const;
const tone = (status: string) => TONE[status as keyof typeof TONE] ?? "neutral";
const MEMBER_TONE = { active: "green", pending: "amber", disabled: "red" } as const;

function Field({ title, children, ltr = false }: { title: string; children: React.ReactNode; ltr?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{title}</dt>
      <dd className={`text-ink ${ltr ? "ltr num" : ""}`}>{children || "—"}</dd>
    </div>
  );
}

async function Accounts({ searchParams }: { searchParams: PageProps<"/admin/accounts">["searchParams"] }) {
  const ctx = await requirePagePermission("platform.account.review");
  const sp = await searchParams;
  const [result, pendingCount] = await Promise.all([
    listAccounts(ctx, { view: sp.view, q: typeof sp.q === "string" ? sp.q : undefined, page: typeof sp.page === "string" ? sp.page : undefined }),
    countPendingClinicians(ctx),
  ]);
  const documents =
    result.kind === "people"
      ? await listAccountDocuments(
          ctx,
          result.items.map((u) => u.id),
        )
      : new Map();
  const view = result.view;
  const pageHref = (page: number) => `?${new URLSearchParams({ view, ...(result.q ? { q: result.q } : {}), ...(page > 1 ? { page: String(page) } : {}) })}`;
  const noun = result.kind === "centers" ? "مرکز" : "حساب";

  return (
    <div className="space-y-6">
      <SectionBanner
        title="حساب‌ها و مراکز"
        description="همه‌ی درمانگران، درمانگران سیار، مراکز و کاربران سامانه. درمانگری که ثبت‌نام می‌کند تا تأیید شما نتواند کار کند."
        icon={<UsersIcon className="size-6" />}
      />
      <nav aria-label="نوع حساب" className="flex gap-1 overflow-x-auto rounded-2xl bg-surface-raised p-1 shadow-soft sm:inline-flex">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={`?view=${t.value}`}
            aria-current={t.value === view ? "page" : undefined}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition-colors duration-150 ${
              t.value === view ? "bg-brand-600 text-white" : "text-ink-muted hover:bg-surface-sunk hover:text-ink"
            }`}
          >
            {t.text}
            {t.value === "pending" && pendingCount ? (
              <span className="num rounded-md bg-amber-400 px-1.5 text-[11px] font-bold text-navy-950">{toFaDigits(pendingCount)}</span>
            ) : null}
          </Link>
        ))}
      </nav>
      <form role="search" className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="view" value={view} />
        <label className="relative min-w-64 flex-1 sm:max-w-md">
          <span className="sr-only">جست‌وجو</span>
          <SearchIcon className="pointer-events-none absolute inset-s-3 top-1/2 size-4.5 -translate-y-1/2 text-ink-faint" />
          <input
            name="q"
            defaultValue={result.q}
            placeholder={result.kind === "centers" ? "نام مرکز، شهر یا تلفن" : "نام، نام کاربری، موبایل، ایمیل یا شماره نظام"}
            className="w-full rounded-[10px] border border-line-control bg-white py-2.5 ps-10 pe-3 text-[15px] outline-none focus:border-brand-600 focus:ring-4 focus:ring-brand-600/12"
          />
        </label>
        <button className="btn btn-secondary">جست‌وجو</button>
        <span className="num text-sm text-ink-muted">
          {toFaDigits(result.total)} {noun}
        </span>
      </form>

      {result.items.length === 0 ? (
        <EmptyState title={result.q ? `${noun}ی با این مشخصات پیدا نشد` : view === "pending" ? "درمانگری منتظر تأیید نیست" : "موردی در این فهرست نیست"} />
      ) : result.kind === "people" ? (
        <div className="space-y-4">
          {result.items.map((u) => {
            const docs = documents.get(u.id) ?? [];
            return (
              <article key={u.id} className="rounded-[20px] bg-surface-raised p-5 shadow-soft sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-brand-50 font-bold text-brand-700">
                      {u.fullName.trim().charAt(0)}
                    </span>
                    <div>
                      <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-ink">
                        {u.fullName}
                        {u.isPlatformAdmin ? <Badge tone="purple">مدیر سامانه</Badge> : null}
                        {u.profile?.employmentTypeCode ? (
                          <Badge tone={u.profile.employmentTypeCode === "mobile" ? "amber" : "blue"}>{label("employment", u.profile.employmentTypeCode)}</Badge>
                        ) : null}
                        {!u.profile && !u.isPlatformAdmin ? <Badge>حساب ساخته‌شده توسط مرکز</Badge> : null}
                        {u.status !== "active" ? <Badge tone="red">حساب تعلیق‌شده</Badge> : null}
                      </h2>
                      <p className="text-sm text-ink-muted">
                        <span className="ltr">{u.username}</span> · ثبت {formatDateTimeFa(u.createdAt)}
                      </p>
                    </div>
                  </div>
                  {u.profile ? (
                    <StatusBadge tone={tone(u.profile.approvalStatus)} live={u.profile.approvalStatus === "pending"}>
                      {label("approval", u.profile.approvalStatus)}
                    </StatusBadge>
                  ) : null}
                </div>

                <dl className="my-5 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <Field title="موبایل" ltr>
                    {u.mobile ? toFaDigits(u.mobile) : null}
                  </Field>
                  <Field title="ایمیل" ltr>
                    {u.email}
                  </Field>
                  <Field title="آخرین ورود">{u.lastLoginAt ? formatDateTimeFa(u.lastLoginAt) : "هنوز وارد نشده"}</Field>
                  {u.profile ? (
                    <>
                      <Field title="مدرک تحصیلی">{u.profile.degreeCode ? label("degree", u.profile.degreeCode) : null}</Field>
                      <Field title="شماره نظام دامپزشکی">{u.profile.vetCouncilNumber ? toFaDigits(u.profile.vetCouncilNumber) : null}</Field>
                      <Field title="کد ملی" ltr>
                        {u.profile.nationalId ? toFaDigits(u.profile.nationalId) : null}
                      </Field>
                      <Field title="تاریخ تولد">{u.profile.birthDate ? formatJalali(u.profile.birthDate) : null}</Field>
                      <Field title="موبایل کاری" ltr>
                        {u.profile.workMobile ? toFaDigits(u.profile.workMobile) : null}
                      </Field>
                      <Field title="زمینه فعالیت">{u.profile.activityAreas.map((a) => label("activityArea", a)).join("، ")}</Field>
                    </>
                  ) : null}
                </dl>

                <div className="mb-4">
                  <p className="mb-2 text-xs text-ink-muted">مراکز</p>
                  {u.memberships.length === 0 ? (
                    <p className="text-sm text-ink-soft">هنوز در هیچ مرکزی عضو نیست.</p>
                  ) : (
                    <ul className="flex flex-wrap gap-2">
                      {u.memberships.map((m) => (
                        <li
                          key={`${m.organizationName}-${m.roleCode}`}
                          className="flex flex-wrap items-center gap-1.5 rounded-xl bg-surface px-3 py-1.5 text-sm ring-1 ring-line-soft"
                        >
                          <span className="font-semibold text-ink">{m.organizationName}</span>
                          {m.registeredByClinician ? <span className="text-xs text-ink-muted">(مرکز خود درمانگر)</span> : null}
                          <span className="text-ink-muted">· {label("role", m.roleCode)}</span>
                          <StatusBadge tone={MEMBER_TONE[m.status as keyof typeof MEMBER_TONE] ?? "neutral"}>{label("membershipStatus", m.status)}</StatusBadge>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {u.profile?.experienceText || u.profile?.trainingCourses ? (
                  <details className="mb-4 rounded-xl bg-surface px-4 py-2 ring-1 ring-line-soft">
                    <summary className="cursor-pointer py-1 text-sm font-semibold text-brand-700">سوابق و دوره‌ها</summary>
                    <div className="space-y-3 py-2 text-sm leading-7 text-ink-soft">
                      {u.profile.experienceText ? <p className="whitespace-pre-line">{u.profile.experienceText}</p> : null}
                      {u.profile.trainingCourses ? <p className="whitespace-pre-line">{u.profile.trainingCourses}</p> : null}
                    </div>
                  </details>
                ) : null}

                {u.profile ? (
                  <details
                    className="mb-4 rounded-xl bg-surface px-4 py-2 ring-1 ring-line-soft"
                    open={u.profile.approvalStatus === "pending" && docs.length > 0}
                  >
                    <summary className="cursor-pointer py-1 text-sm font-semibold text-brand-700">مدارک ({toFaDigits(docs.length)})</summary>
                    <DocumentList documents={docs} />
                  </details>
                ) : null}

                {u.profile?.approvalNote && u.profile.approvalStatus !== "approved" ? (
                  <p className="mb-4 rounded-xl bg-surface px-4 py-3 text-sm text-ink-soft ring-1 ring-line-soft">یادداشت تصمیم: {u.profile.approvalNote}</p>
                ) : null}

                <div className="space-y-3">
                  {u.profile && u.profile.approvalStatus !== "approved" ? <ClinicianDecisionForm userId={u.id} status={u.profile.approvalStatus} /> : null}
                  {!u.isPlatformAdmin && u.id !== ctx.userId ? <AccountManageForm userId={u.id} suspended={u.status !== "active"} /> : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {result.items.map((o) => (
            <article key={o.id} className="rounded-[20px] bg-surface-raised p-5 shadow-soft sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-ink">
                    {o.name}
                    {o.registeredByClinician ? (
                      <Badge tone="amber">ثبت درمانگر سیار یا مستقل</Badge>
                    ) : (
                      <Badge tone={view === "centers" ? "green" : "purple"}>{view === "centers" ? "مرکز فیزیوتراپی" : "فقط ارجاع‌دهنده"}</Badge>
                    )}
                    {o.status !== "active" ? <Badge tone="red">غیرفعال</Badge> : null}
                  </h2>
                  <p className="text-sm text-ink-muted">
                    {[o.province, o.city].filter(Boolean).join("، ") || "بدون نشانی"} · ثبت {formatDateTimeFa(o.createdAt)}
                  </p>
                </div>
                <StatusBadge tone={tone(o.approvalStatus)} live={o.approvalStatus === "pending"}>
                  {label("approval", o.approvalStatus)}
                </StatusBadge>
              </div>
              <dl className="my-5 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
                <Field title="مدیر مرکز">{o.adminName}</Field>
                <Field title="موبایل مدیر" ltr>
                  {o.adminMobile ? toFaDigits(o.adminMobile) : null}
                </Field>
                <Field title="تلفن مرکز" ltr>
                  {o.phone ? toFaDigits(o.phone) : null}
                </Field>
                <Field title="اعضای فعال">{toFaDigits(o.activeMembers)}</Field>
                <Field title="درخواست عضویت">{toFaDigits(o.pendingMembers)}</Field>
              </dl>
              <Link
                href={`/admin/organizations?${new URLSearchParams({ status: o.approvalStatus, q: o.name })}`}
                className="text-sm font-semibold text-brand-700 hover:underline"
              >
                تأیید، تعلیق یا ساخت حساب برای این مرکز
              </Link>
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
