import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getMe } from "@/modules/auth/service";
import { canAddOwnCenter, getOrganizationDirectory } from "@/modules/organizations/service";
import { requireUser } from "@/shared/http/guard";
import { OwnCenterForm } from "@/ui/centers/center-choice";
import { Card, Loading, PageHeader } from "@/ui/components";
import { MembershipRequestForm } from "../../dashboard/membership-request-form";

export const metadata: Metadata = { title: "افزودن مرکز" };

export default function AddCenterPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AddCenter />
    </Suspense>
  );
}

/** «افزودن مرکز» of a therapist: a center not in Pet Physio, or membership in a registered one. */
async function AddCenter() {
  const ctx = await requireUser();
  if (!(await canAddOwnCenter(ctx))) redirect("/dashboard");
  const [me, directory] = await Promise.all([getMe(ctx), getOrganizationDirectory()]);
  const mine = new Set(me.memberships.map((m) => m.organizationId));
  const joinable = directory.filter((c) => !mine.has(c.id));

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/dashboard" className="text-sm text-ink-muted hover:text-ink">
        بازگشت به داشبورد
      </Link>
      <PageHeader title="افزودن مرکز" description="مرکز تازه کنار مراکز فعلی‌تان اضافه می‌شود؛ مرکز فعال را از کارت بالای منو عوض کنید." />
      <Card title="مرکزی که در پت فیزیو نیست" description="درمانگر سیار یا مستقل: نام مرکز را بنویسید؛ شما مدیر آن هستید و همه‌ی دسترسی‌ها را دارید.">
        <OwnCenterForm />
      </Card>
      {joinable.length > 0 ? (
        <Card title="عضویت در یک مرکز ثبت‌شده" description="درخواست برای مدیر همان مرکز فرستاده می‌شود و پس از تأیید فعال می‌شود.">
          <MembershipRequestForm centers={joinable.map((c) => ({ value: c.id, label: c.city ? `${c.name} (${c.city})` : c.name }))} />
        </Card>
      ) : null}
    </div>
  );
}
