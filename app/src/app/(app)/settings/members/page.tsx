import { can } from "@/modules/auth/context";
import type { Metadata } from "next";
import { Suspense } from "react";
import { listMemberDocuments } from "@/modules/files/service";
import { deletesRecords } from "@/modules/auth/permissions";
import { listMemberships } from "@/modules/memberships/service";
import type { RoleCode } from "@/shared/db/schema/codes";
import { listFacilities } from "@/modules/organizations/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { NoticeBanner, SectionBanner } from "@/ui/banners";
import { Badge, Card, EmptyState, Loading, StatusBadge } from "@/ui/components";
import { UsersIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { CreateAccountForm } from "@/ui/create-account-form";
import { DocumentList } from "@/ui/documents";
import { ResetLinkButton } from "@/ui/reset-link";
import { MembershipDecisionForm } from "./decision-form";

export const metadata: Metadata = { title: "اعضای مرکز" };

export default function MembersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Members />
    </Suspense>
  );
}

const STATUS_TONE = { active: "green", pending: "amber", disabled: "red" } as const;
/** Roles the admin can allow to delete patient records and episodes (the admin always can). */
const DELETE_GRANT_ROLES = ["clinician", "branch_manager", "assistant"];

async function Members() {
  const ctx = await requirePagePermission("member.manage");
  const [members, facilities, documents] = await Promise.all([listMemberships(ctx), listFacilities(ctx), listMemberDocuments(ctx)]);
  const pending = members.filter((m) => m.status === "pending");
  const others = members.filter((m) => m.status !== "pending");
  const facilityOptions = facilities.map((f) => ({ value: f.id, label: f.name }));
  // A referring-only clinic has no physiotherapy roles: its people are admins or referrers.
  const referringCenter = can(ctx, "referral.create") && !can(ctx, "patient.read");
  const assignable = referringCenter ? ["org_admin", "referrer"] : ctx.roleCode === "org_admin" ? undefined : ["clinician", "assistant", "reception", "referrer"];

  const row = (m: (typeof members)[number]) => (
    <article key={m.id} className="rounded-2xl bg-surface p-4 ring-1 ring-line-soft sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-brand-50 font-bold text-brand-700">
            {m.fullName.trim().charAt(0)}
          </span>
          <div>
            <p className="font-bold text-ink">{m.fullName}</p>
            <p className="text-xs text-ink-muted">
              <span className="ltr">{m.username}</span>
              {m.degreeCode ? ` · ${label("degree", m.degreeCode)}` : ""}
              {m.vetCouncilNumber ? ` · نظام دامپزشکی ${toFaDigits(m.vetCouncilNumber)}` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge>{label("role", m.roleCode)}</Badge>
          {m.accountDeleted ? <Badge tone="red">حساب حذف‌شده</Badge> : m.accountSuspended ? <Badge tone="red">حساب تعلیق‌شده</Badge> : null}
          {m.clinicianApproval && m.clinicianApproval !== "approved" ? (
            <Badge tone="amber">{m.clinicianApproval === "pending" ? "در انتظار تأیید مدیر سامانه" : "حساب درمانگر تأیید نشده"}</Badge>
          ) : null}
          {m.roleCode !== "org_admin" && m.status === "active" && deletesRecords(m.roleCode as RoleCode, m.canDeleteRecords, m.employmentTypeCode) ? (
            <Badge tone="red">اجازه‌ی حذف پرونده</Badge>
          ) : null}
          <StatusBadge tone={STATUS_TONE[m.status as keyof typeof STATUS_TONE] ?? "neutral"} live={m.status === "pending"}>
            {label("membershipStatus", m.status)}
          </StatusBadge>
          <span className="text-xs text-ink-faint">{formatDateTimeFa(m.requestedAt)}</span>
        </div>
      </div>
      {documents.get(m.userId)?.length ? (
        <details className="group mb-4 rounded-xl bg-surface-raised px-4 py-2 ring-1 ring-line-soft" open={m.status === "pending"}>
          <summary className="cursor-pointer list-none py-1 text-sm font-semibold text-brand-700">
            مدارک ({toFaDigits(documents.get(m.userId)!.length)})
          </summary>
          <DocumentList documents={documents.get(m.userId)!} />
        </details>
      ) : null}
      {m.id !== ctx.membershipId ? (
        <div className="space-y-3">
          <MembershipDecisionForm
            membershipId={m.id}
            status={m.status}
            roleCode={m.roleCode}
            facilities={facilityOptions}
            assignableRoles={assignable}
            deleteGrant={
              ctx.roleCode === "org_admin" && !referringCenter && DELETE_GRANT_ROLES.includes(m.roleCode)
                ? {
                    value: m.canDeleteRecords === null ? "default" : m.canDeleteRecords ? "yes" : "no",
                    byDefault: deletesRecords(m.roleCode as RoleCode, null, m.employmentTypeCode),
                  }
                : undefined
            }
          />
          {m.status === "active" && (!assignable || assignable.includes(m.roleCode)) ? (
            <div className="border-t border-line-soft pt-3">
              <ResetLinkButton userId={m.userId} />
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-ink-muted">این عضویت خودتان است و از اینجا قابل تغییر نیست.</p>
      )}
    </article>
  );

  return (
    <div className="space-y-6">
      <SectionBanner title="اعضای مرکز" description="تأیید درخواست عضویت درمانگران و تعیین نقش و شعبه هر عضو" icon={<UsersIcon className="size-6" />} />
      {pending.length > 0 ? (
        <NoticeBanner tone="waiting" title={`${toFaDigits(pending.length)} درخواست عضویت منتظر تصمیم شماست`}>
          تا تأیید نکنید، این افراد به هیچ پرونده‌ای دسترسی ندارند.
        </NoticeBanner>
      ) : null}
      {pending.length > 0 ? (
        <Card title="در انتظار تأیید">
          <div className="space-y-3">{pending.map(row)}</div>
        </Card>
      ) : null}
      <Card
        title="ساخت حساب"
        description="برای همکارانی که خودشان ثبت‌نام نمی‌کنند؛ مثلاً جراحان بیمارستان با نقش «ارجاع‌دهنده» که فقط بیمار برای فیزیوتراپی ارجاع می‌دهند و به پرونده‌ها دسترسی ندارند."
      >
        <CreateAccountForm roles={assignable} facilities={facilityOptions} />
      </Card>
      <Card title="اعضا" description="غیرفعال‌سازی عضویت، دسترسی را بلافاصله قطع می‌کند.">
        {others.length ? <div className="space-y-3">{others.map(row)}</div> : <EmptyState title="هنوز عضوی ثبت نشده است" />}
      </Card>
    </div>
  );
}
