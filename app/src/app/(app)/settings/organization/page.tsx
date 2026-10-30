import type { Metadata } from "next";
import { Suspense } from "react";
import { getOrganizationLogoUrls } from "@/modules/files/service";
import { getAssessmentPolicy, getCurrentOrganization } from "@/modules/organizations/service";
import { requirePagePermission } from "@/shared/http/guard";
import { NoticeBanner, SectionBanner } from "@/ui/banners";
import { Card, Loading, StatusBadge } from "@/ui/components";
import { BuildingIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { OrganizationSettingsForm } from "./form";
import { LogoSettings } from "./logo";
import { AssessmentPolicyForm } from "./policy";
import { clinicalEvaluationEnabled } from "@/shared/config/features";

export const metadata: Metadata = { title: "مشخصات مرکز" };

export default function OrganizationSettingsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <OrganizationSettings />
    </Suspense>
  );
}

const TONE = {
  pending: "amber",
  approved: "green",
  rejected: "red",
  suspended: "neutral",
} as const;

async function OrganizationSettings() {
  const ctx = await requirePagePermission("org.manage");
  const [org, policy] = await Promise.all([getCurrentOrganization(ctx), getAssessmentPolicy(ctx)]);
  const logo = (await getOrganizationLogoUrls(ctx.userId, [org.id])).get(org.id) ?? null;
  return (
    <div className="space-y-6">
      <SectionBanner
        title="مشخصات مرکز"
        description="این اطلاعات به مدیر سامانه و درمانگرانی که برای عضویت درخواست می‌دهند نمایش داده می‌شود."
        icon={<BuildingIcon className="size-6" />}
        actions={<StatusBadge tone={TONE[org.approvalStatus as keyof typeof TONE] ?? "neutral"}>{label("approval", org.approvalStatus)}</StatusBadge>}
      />
      {org.approvalStatus === "suspended" || org.approvalStatus === "rejected" ? (
        <NoticeBanner tone="warning" title={`مرکز ${label("approval", org.approvalStatus)} است`}>
          {org.approvalNote ?? "برای پیگیری با مدیر سامانه تماس بگیرید."}
        </NoticeBanner>
      ) : null}
      {clinicalEvaluationEnabled() ? (
        <Card
          title="سیاست‌های ارزیابی"
          description="زمان ارزیابی مجدد دوره‌های فعال. واحد معیارهای عددی همیشه الزامی است و نمودارها فقط معیارهای هم‌تعریف را کنار هم می‌گذارند."
        >
          <AssessmentPolicyForm reassessmentIntervalDays={policy.reassessmentIntervalDays} />
        </Card>
      ) : null}
      <Card title="لوگوی مرکز" description="در سربرگ پنل برای اعضای مرکز نمایش داده می‌شود.">
        <LogoSettings logoUrl={logo} />
      </Card>
      <OrganizationSettingsForm
        values={{
          name: org.name,
          founderName: org.founderName,
          province: org.province,
          city: org.city,
          phone: org.phone,
          foundedOn: org.foundedOn,
          licenseStatus: org.licenseStatus,
          website: org.website,
          socialUrl: org.socialUrl,
          activityAreas: org.activityAreas,
          address: org.address,
          publicMessage: org.publicMessage,
          acceptsReferrals: org.acceptsReferrals,
        }}
      />
    </div>
  );
}
