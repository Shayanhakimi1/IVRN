import type { Metadata } from "next";
import { Suspense } from "react";
import { getMe } from "@/modules/auth/service";
import { listMyDocuments } from "@/modules/files/service";
import { requireUser } from "@/shared/http/guard";
import { SectionBanner } from "@/ui/banners";
import { Card, DefinitionList, Loading, StatusBadge } from "@/ui/components";
import { LeaveCenterForm } from "@/ui/centers/leave-form";
import { ShieldIcon } from "@/ui/icons";
import { DocumentList, UploadDocumentForm } from "@/ui/documents";
import { label } from "@/ui/labels";
import { ChangePasswordForm } from "./password-form";

export const metadata: Metadata = { title: "حساب من" };

export default function AccountPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Account />
    </Suspense>
  );
}

async function Account() {
  const ctx = await requireUser();
  const [me, documents] = await Promise.all([getMe(ctx), ctx.isPlatformAdmin ? [] : listMyDocuments(ctx)]);
  return (
    <div className="space-y-6">
      <SectionBanner title="حساب من" description="اطلاعات ورود و امنیت حساب" icon={<ShieldIcon className="size-6" />} />
      <Card title="مشخصات">
        <DefinitionList
          items={[
            { label: "نام", value: me.user?.fullName },
            { label: "نام کاربری", value: <span className="ltr">{me.user?.username}</span> },
            { label: "ایمیل", value: me.user?.email ? <span className="ltr">{me.user.email}</span> : "—" },
            {
              label: "عضویت‌ها",
              value: me.memberships.length
                ? me.memberships.map((m) => `${m.organizationName} (${label("role", m.roleCode)})`).join("، ")
                : ctx.isPlatformAdmin
                  ? "مدیر سامانه"
                  : "—",
            },
          ]}
        />
      </Card>
      {!ctx.isPlatformAdmin && me.memberships.some((m) => m.status !== "disabled") ? (
        <Card title="مراکز من" description="مرکزهایی که در آن‌ها کار می‌کنید یا درخواست عضویت داده‌اید. اگر دیگر با مرکزی همکاری نمی‌کنید، از آن خارج شوید.">
          <ul className="divide-y divide-line-soft">
            {me.memberships
              .filter((m) => m.status !== "disabled")
              .map((m) => (
                <li key={m.membershipId} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{m.organizationName}</span>
                    <span className="text-sm text-ink-muted">{label("role", m.roleCode)}</span>
                    <StatusBadge tone={m.status === "active" ? "green" : "amber"} live={m.status === "pending"}>
                      {label("membershipStatus", m.status)}
                    </StatusBadge>
                  </div>
                  <LeaveCenterForm organizationId={m.organizationId} pending={m.status === "pending"} />
                </li>
              ))}
          </ul>
        </Card>
      ) : null}
      {!ctx.isPlatformAdmin ? (
        <Card
          title="مدارک من"
          description="مدرک تحصیلی، کارت نظام دامپزشکی و گواهی دوره‌ها. فقط شما و مدیر مرکزهایی که در آن‌ها عضو هستید یا درخواست داده‌اید آن‌ها را می‌بینید."
        >
          <DocumentList documents={documents} deletable />
          <div className="mt-5 border-t border-line-soft pt-5">
            <UploadDocumentForm />
          </div>
        </Card>
      ) : null}
      <Card title="تغییر رمز عبور" description="پس از تغییر رمز، همه‌ی نشست‌های دیگر شما (دستگاه‌های دیگر) بسته می‌شوند.">
        <ChangePasswordForm />
      </Card>
    </div>
  );
}
