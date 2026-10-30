import type { Metadata } from "next";
import { Suspense } from "react";
import { listFacilities } from "@/modules/organizations/service";
import { toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { SectionBanner } from "@/ui/banners";
import { Card, Loading, StatusBadge } from "@/ui/components";
import { BuildingIcon } from "@/ui/icons";
import { CreateFacilityForm, EditFacilityForm } from "./forms";

export const metadata: Metadata = { title: "شعبه‌ها" };

export default function FacilitiesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Facilities />
    </Suspense>
  );
}

async function Facilities() {
  const ctx = await requirePagePermission("org.manage");
  const facilities = await listFacilities(ctx);
  return (
    <div className="space-y-6">
      <SectionBanner
        title="شعبه‌ها"
        description="هر دوره درمان در یک شعبه ثبت می‌شود. دسترسی اعضا را می‌توانید به شعبه‌های خاص محدود کنید."
        icon={<BuildingIcon className="size-6" />}
      />
      <Card title="شعبه‌های مرکز">
        <ul className="space-y-3">
          {facilities.map((f) => (
            <li key={f.id} className="rounded-2xl bg-surface p-4 ring-1 ring-line-soft">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-ink">
                    {f.name} <span className="ltr text-xs font-normal text-ink-faint">{f.code}</span>
                  </p>
                  <p className="text-sm text-ink-muted">
                    {[f.city, f.address].filter(Boolean).join("، ") || "آدرس ثبت نشده"}
                    {f.phone ? <span className="ltr num"> · {toFaDigits(f.phone)}</span> : null}
                  </p>
                </div>
                <StatusBadge tone={f.status === "active" ? "green" : "neutral"}>{f.status === "active" ? "فعال" : "غیرفعال"}</StatusBadge>
              </div>
              <EditFacilityForm facility={f} />
            </li>
          ))}
        </ul>
      </Card>
      <Card title="افزودن شعبه" description="کد شعبه کوتاه و لاتین است و بعداً قابل تغییر نیست؛ مثلاً north یا branch-2.">
        <CreateFacilityForm />
      </Card>
    </div>
  );
}
