import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getReferralAccess, listReferralTargets } from "@/modules/referrals/service";
import { requirePagePermission } from "@/shared/http/guard";
import { EmptyState, Loading, PageHeader } from "@/ui/components";
import { ReferralForm } from "@/ui/referrals/referral-form";

export const metadata: Metadata = { title: "ارجاع جدید" };

async function Guarded() {
  const ctx = await requirePagePermission("referral.create");
  // A physiotherapy center receives referrals; it does not send them.
  if (!(await getReferralAccess(ctx)).canSend) redirect("/referrals");
  const targets = await listReferralTargets(ctx);
  if (targets.length === 0) {
    return <EmptyState title="فعلاً مرکزی برای پذیرش ارجاع ثبت نشده است">مراکزی که فیزیوتراپی انجام می‌دهند پس از تأیید مدیر سامانه اینجا نمایش داده می‌شوند.</EmptyState>;
  }
  // A surgery department refers to its own hospital's physiotherapy by default.
  const own = targets.find((t) => t.id === ctx.organizationId);
  return <ReferralForm targets={targets} defaultTargetId={own?.id} />;
}

export default function NewReferralPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/referrals" className="text-sm text-ink-muted hover:text-ink">
        بازگشت به ارجاع‌ها
      </Link>
      <div className="mt-3">
        <PageHeader
          title="ارجاع برای فیزیوتراپی"
          description="همان فیلدهای فرم پذیرش، به‌علاوه‌ی تصویربرداری تشخیصی. پرونده در مرکز فیزیوتراپی وقتی ساخته می‌شود که فیزیوتراپیست ارجاع را بپذیرد."
        />
      </div>
      <Suspense fallback={<Loading />}>
        <Guarded />
      </Suspense>
    </div>
  );
}
