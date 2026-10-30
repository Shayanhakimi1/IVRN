import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { listMeasureDefinitions } from "@/modules/measures/service";
import { toFaDigits } from "@/shared/dates/jalali";
import { requireUser } from "@/shared/http/guard";
import { NoticeBanner } from "@/ui/banners";
import { Badge, ButtonLink, Card, Loading, PageHeader, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { PlusIcon } from "@/ui/icons";
import { label } from "@/ui/labels";

export const metadata: Metadata = { title: "کاتالوگ معیارها" };

export default function MeasuresPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Measures />
    </Suspense>
  );
}

const STATUS_TONE = { draft: "amber", published: "green", retired: "neutral" } as const;

async function Measures() {
  const ctx = await requireUser();
  if (!can(ctx, "episode.read") && !can(ctx, "template.manage")) redirect("/dashboard");
  const rows = await listMeasureDefinitions(ctx);
  const pendingShared = rows.filter((r) => !r.organizationId).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="کاتالوگ معیارهای بالینی"
        description="هر معیار کد پایدار، واحد، نسخه‌ی مقیاس و جهت بهبود دارد. تعریف منتشرشده تغییر نمی‌کند؛ اصلاح یعنی نسخه‌ی جدید مقیاس، تا داده‌های قبلی معنای خودشان را نگه دارند."
        actions={
          can(ctx, "template.manage") ? (
            <ButtonLink href="/clinical/measures/new" icon={<PlusIcon className="size-4" />}>
              تعریف معیار جدید
            </ButtonLink>
          ) : null
        }
      />
      {pendingShared ? (
        <NoticeBanner tone="waiting" title={`${toFaDigits(pendingShared)} معیار پایه منتظر بررسی مسئول بالینی است`}>
          معیارهای پایه (مقیاس‌های لنگش، درد و عصبی، BCS، MCS، وزن، ROM و محیط عضله) به‌صورت پیش‌نویس آمده‌اند. هر کدام را باز کنید، برای مرکز بردارید، متن و منبع را تأیید کنید و منتشر کنید. تا انتشار، در فرم منتشرشده قابل استفاده نیستند.
        </NoticeBanner>
      ) : null}
      <Card className="p-0! sm:p-0!">
        <div className="px-5 pb-5 sm:px-6">
          <Table head={["معیار", "کد و نسخه", "نوع", "واحد", "جهت بهبود", "دامنه", "وضعیت"]}>
            {rows.map((m) => (
              <Tr key={m.id}>
                <Td>
                  <Link href={`/clinical/measures/${m.id}`} className="font-bold text-ink hover:text-brand-600">
                    {m.labelFa}
                  </Link>
                  <span className="mt-0.5 flex gap-1">
                    {m.organizationId ? <Badge tone="blue">مرکز</Badge> : <Badge>پایه‌ی مشترک</Badge>}
                    {m.isInternalScale ? <Badge tone="amber">مقیاس داخلی</Badge> : null}
                  </span>
                </Td>
                <Td className="ltr whitespace-nowrap text-start font-mono text-xs">
                  {m.measureCode} v{m.scaleVersion}
                </Td>
                <Td>{label("measureType", m.dataType)}</Td>
                <Td className="ltr text-start">{m.unitCode ?? "—"}</Td>
                <Td>{label("direction", m.directionOfBetterment)}</Td>
                <Td className="num whitespace-nowrap">{m.min != null || m.max != null ? `${toFaDigits(m.min ?? "…")} تا ${toFaDigits(m.max ?? "…")}` : "—"}</Td>
                <Td>
                  <StatusBadge tone={STATUS_TONE[m.status as keyof typeof STATUS_TONE] ?? "neutral"}>{label("definitionStatus", m.status)}</StatusBadge>
                </Td>
              </Tr>
            ))}
          </Table>
        </div>
      </Card>
    </div>
  );
}
