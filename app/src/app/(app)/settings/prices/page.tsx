import type { Metadata } from "next";
import { Suspense } from "react";
import { getBillingSettings } from "@/modules/billing/service";
import { requirePagePermission } from "@/shared/http/guard";
import { SectionBanner } from "@/ui/banners";
import { Loading } from "@/ui/components";
import { PriceListForm } from "./form";

export const metadata: Metadata = { title: "تعرفه خدمات" };

async function Prices() {
  const ctx = await requirePagePermission("billing.manage");
  const settings = await getBillingSettings(ctx);
  return <PriceListForm services={settings.services} therapistCanEditFees={settings.therapistCanEditFees} />;
}

export default function PricesPage() {
  return (
    <div className="space-y-6">
      <SectionBanner
        title="تعرفه خدمات"
        description="هزینه‌ی هر خدمت هنگام نوبت‌دهی از این فهرست پر می‌شود و در فاکتور صاحب حیوان می‌آید. تغییر تعرفه روی نوبت‌های ثبت‌شده و فاکتورهای صادرشده اثری ندارد."
      />
      <Suspense fallback={<Loading />}>
        <Prices />
      </Suspense>
    </div>
  );
}
