import type { Metadata } from "next";
import { Suspense } from "react";
import { requirePagePermission } from "@/shared/http/guard";
import { Card, Loading, PageHeader } from "@/ui/components";
import { MeasureForm } from "../measure-form";

export const metadata: Metadata = { title: "تعریف معیار جدید" };

async function Gate() {
  await requirePagePermission("template.manage");
  return (
    <Card>
      <MeasureForm />
    </Card>
  );
}

export default function NewMeasurePage() {
  return (
    <div>
      <PageHeader
        title="تعریف معیار جدید"
        description="معیار به‌صورت پیش‌نویس ساخته می‌شود و پس از تأیید مسئول بالینی منتشر می‌شود."
        crumbs={[{ href: "/clinical/measures", text: "کاتالوگ معیارها" }]}
      />
      <Suspense fallback={<Loading />}>
        <Gate />
      </Suspense>
    </div>
  );
}
