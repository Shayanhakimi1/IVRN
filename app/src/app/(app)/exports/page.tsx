import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EXPORT_TTL_HOURS, exportKinds, listExports } from "@/modules/exports/service";
import { formatDateTimeFa, isoToJalali, toFaDigits } from "@/shared/dates/jalali";
import { requireUser } from "@/shared/http/guard";
import { Card, EmptyState, Loading, PageHeader, StatusBadge } from "@/ui/components";
import { clinicalEvaluationEnabled } from "@/shared/config/features";
import { ExportForm } from "@/ui/exports/export-form";
import { DownloadIcon } from "@/ui/icons";

export const metadata: Metadata = { title: "خروجی داده‌ها" };

export default function ExportsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Exports />
    </Suspense>
  );
}

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${toFaDigits(Math.max(1, Math.ceil(bytes / 1024)))} کیلوبایت` : `${toFaDigits((bytes / 1024 / 1024).toFixed(1))} مگابایت`);

async function Exports() {
  const ctx = await requireUser();
  const kinds = exportKinds(ctx);
  if (kinds.length === 0 || !ctx.organizationId) redirect("/dashboard");
  const list = await listExports(ctx);

  return (
    <div className="space-y-6">
      <PageHeader
        title="خروجی داده‌ها"
        description={`فهرست‌های مرکز برای کار روزمره، و داده‌ی بی‌نام برای پژوهش. فایل فقط برای خود شما و تا ${toFaDigits(EXPORT_TTL_HOURS)} ساعت قابل دریافت است و هر دریافت در ممیزی ثبت می‌شود.`}
      />
      <Card title="ساخت خروجی">
        <ExportForm kinds={kinds} evaluation={clinicalEvaluationEnabled()} />
      </Card>
      <Card title="خروجی‌های من" description="فایل‌های منقضی‌شده حذف می‌شوند؛ سابقه‌ی ساخت آن‌ها باقی می‌ماند.">
        {list.length === 0 ? (
          <EmptyState title="هنوز خروجی‌ای نساخته‌اید" />
        ) : (
          <ul className="divide-y divide-line-soft">
            {list.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-ink">
                    {e.title} <span className="ltr text-xs font-normal text-ink-faint">.{e.format === "csv" && e.kind === "research" ? "zip" : e.format}</span>
                  </p>
                  <p className="num text-xs text-ink-muted">
                    {formatDateTimeFa(e.createdAt)} · {toFaDigits(e.rowCount)} ردیف · {size(e.sizeBytes)}
                    {e.filters.from || e.filters.to ? ` · بازه ${e.filters.from ? isoToJalali(e.filters.from) : "…"} تا ${e.filters.to ? isoToJalali(e.filters.to) : "…"}` : ""}
                    {e.downloadCount ? ` · ${toFaDigits(e.downloadCount)} بار دریافت` : ""}
                  </p>
                </div>
                {e.available ? (
                  <>
                    <span className="num text-xs text-ink-muted">تا {formatDateTimeFa(e.expiresAt)}</span>
                    <a href={`/api/v1/exports/${e.id}/download`} className="btn btn-secondary min-h-9 gap-1.5 px-3 text-sm" download>
                      <DownloadIcon className="size-4" />
                      دریافت
                    </a>
                  </>
                ) : (
                  <StatusBadge tone="neutral">منقضی شد</StatusBadge>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
