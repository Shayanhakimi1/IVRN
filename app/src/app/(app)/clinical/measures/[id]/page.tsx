import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { getMeasureDefinition } from "@/modules/measures/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requireUser } from "@/shared/http/guard";
import { NoticeBanner } from "@/ui/banners";
import { Badge, Card, DefinitionList, Loading, PageHeader, StatusBadge } from "@/ui/components";
import { label } from "@/ui/labels";
import { MeasureCommand, MeasureForm } from "../measure-form";

export const metadata: Metadata = { title: "معیار بالینی" };

export default function MeasurePage({ params }: PageProps<"/clinical/measures/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Measure params={params} />
    </Suspense>
  );
}

async function Measure({ params }: { params: PageProps<"/clinical/measures/[id]">["params"] }) {
  const ctx = await requireUser();
  if (!can(ctx, "episode.read") && !can(ctx, "template.manage")) redirect("/dashboard");
  const { id } = await params;
  const m = await getMeasureDefinition(ctx, id).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR")) notFound();
    throw e;
  });
  const manage = can(ctx, "template.manage");
  const publish = can(ctx, "template.publish");
  const own = Boolean(m.organizationId);
  const editable = own && m.status === "draft" && manage;

  return (
    <div className="space-y-5">
      <PageHeader
        title={m.labelFa}
        description={`${m.measureCode} · نسخه‌ی مقیاس ${toFaDigits(m.scaleVersion)}`}
        crumbs={[{ href: "/clinical/measures", text: "کاتالوگ معیارها" }]}
        actions={
          <span className="flex gap-1.5">
            {own ? <Badge tone="blue">مرکز</Badge> : <Badge>پایه‌ی مشترک</Badge>}
            <StatusBadge tone={m.status === "published" ? "green" : m.status === "draft" ? "amber" : "neutral"}>{label("definitionStatus", m.status)}</StatusBadge>
          </span>
        }
      />

      {!own ? (
        <NoticeBanner
          tone="waiting"
          title="تعریف پایه‌ی مشترک، فقط‌خواندنی"
          action={undefined}
        >
          این تعریف برای همه‌ی مراکز یکسان است. برای استفاده در فرم‌های مرکز، آن را برای مرکز بردارید، متن سطح‌ها و منبع را بررسی و تأیید کنید و منتشر کنید.
        </NoticeBanner>
      ) : m.status === "published" ? (
        <NoticeBanner tone="success" title={`منتشرشده در ${formatDateTimeFa(m.publishedAt)}`}>
          این نسخه تغییر نمی‌کند. برای اصلاح، نسخه‌ی جدید مقیاس بسازید؛ داده‌های ثبت‌شده با این نسخه معنای خود را نگه می‌دارند.
        </NoticeBanner>
      ) : null}

      {editable ? (
        <Card>
          <MeasureForm
            id={m.id}
            defaults={{
              measureCode: m.measureCode,
              labelFa: m.labelFa,
              dataType: m.dataType,
              unitCode: m.unitCode,
              min: m.min,
              max: m.max,
              decimals: m.decimals,
              options: m.options,
              directionOfBetterment: m.directionOfBetterment,
              definitionFa: m.definitionFa,
              sourceReference: m.sourceReference,
            }}
          />
        </Card>
      ) : (
        <Card title="تعریف">
          <DefinitionList
            items={[
              { label: "نوع داده", value: label("measureType", m.dataType) },
              { label: "واحد", value: m.unitCode },
              { label: "جهت بهبود", value: label("direction", m.directionOfBetterment) },
              { label: "دامنه", value: m.min != null || m.max != null ? `${toFaDigits(m.min ?? "…")} تا ${toFaDigits(m.max ?? "…")}` : null },
              { label: "رقم اعشار", value: toFaDigits(m.decimals) },
              { label: "مقیاس داخلی", value: m.isInternalScale ? "بله (اعتبارسنجی‌نشده)" : "خیر" },
            ]}
          />
          {m.options.length ? (
            <ol className="mt-5 space-y-1.5 text-sm">
              {m.options.map((o) => (
                <li key={o.code} className="rounded-lg border border-line-soft px-3 py-2">
                  <span className="ltr block text-start">{o.labelFa}</span>
                  {o.definitionFa ? <span className="block text-xs text-ink-muted">{o.definitionFa}</span> : null}
                </li>
              ))}
            </ol>
          ) : null}
          {m.definitionFa ? <p className="mt-4 whitespace-pre-line text-sm text-ink-soft">{m.definitionFa}</p> : null}
          {m.sourceReference ? <p className="mt-3 text-xs text-ink-muted">منبع: {m.sourceReference}</p> : null}
        </Card>
      )}

      {manage ? (
        <Card title="اقدام‌ها">
          <div className="flex flex-wrap items-start gap-6">
            {!own ? <MeasureCommand id={m.id} command="adopt" label="برداشتن برای مرکز (پیش‌نویس)" /> : null}
            {own && m.status === "draft" && publish ? (
              <MeasureCommand
                id={m.id}
                command="publish"
                label="انتشار معیار"
                confirm="منبع، واحد و متن همه‌ی سطح‌ها را مسئول بالینی تأیید کرده است. پس از انتشار تغییر نمی‌کند."
              />
            ) : null}
            {own && m.status === "published" ? <MeasureCommand id={m.id} command="new-version" label="نسخه‌ی جدید مقیاس" variant="secondary" /> : null}
            {own && m.status === "published" && publish ? (
              <MeasureCommand id={m.id} command="retire" label="بازنشسته کردن" variant="secondary" confirm="فرم‌های جدید دیگر این نسخه را نمی‌گیرند؛ داده‌های قبلی می‌مانند." />
            ) : null}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
