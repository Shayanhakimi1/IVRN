import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { getTemplate } from "@/modules/templates/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requireUser } from "@/shared/http/guard";
import { NoticeBanner } from "@/ui/banners";
import { Badge, Card, Loading, PageHeader, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { label } from "@/ui/labels";
import { NewDraftButton, TemplateStatusButton } from "../builder";

export const metadata: Metadata = { title: "نسخه‌های فرم" };

export default function TemplatePage({ params }: PageProps<"/form-templates/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Template params={params} />
    </Suspense>
  );
}

async function Template({ params }: { params: PageProps<"/form-templates/[id]">["params"] }) {
  const ctx = await requireUser();
  if (!can(ctx, "template.manage") && !can(ctx, "episode.read")) redirect("/dashboard");
  const { id } = await params;
  const { template: t, versions } = await getTemplate(ctx, id).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR")) notFound();
    throw e;
  });
  const manage = can(ctx, "template.manage");
  const hasDraft = versions.some((v) => v.status === "draft");

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.nameFa}
        description={t.descriptionFa ?? `فرم ${label("templateTrack", t.trackCode)}`}
        crumbs={[{ href: "/form-templates", text: "فرم‌ساز و نسخه‌ها" }]}
        actions={
          <span className="flex gap-1.5">
            <Badge tone="blue">{label("templateTrack", t.trackCode)}</Badge>
            <StatusBadge tone={t.status === "active" ? "green" : "neutral"}>{label("templateStatus", t.status)}</StatusBadge>
          </span>
        }
      />
      {t.status === "inactive" ? (
        <NoticeBanner tone="waiting" title="فرم غیرفعال است">
          ارزیابی جدید با این فرم شروع نمی‌شود. ارزیابی‌های قبلی و نسخه‌هایشان دست نخورده‌اند.
        </NoticeBanner>
      ) : null}
      <Card title="نسخه‌ها" description="نسخه‌ی منتشرشده یک snapshot قفل‌شده است؛ ارزیابی‌های قبلی همیشه با نسخه‌ی خودشان نمایش داده می‌شوند.">
        <Table head={["نسخه", "وضعیت", "تعداد فیلد", "انتشار", "آخرین تغییر"]}>
          {versions.map((v) => (
            <Tr key={v.id}>
              <Td>
                <Link href={`/form-templates/${t.id}/versions/${v.id}`} className="num font-bold text-ink hover:text-brand-600">
                  نسخه {toFaDigits(v.versionNumber)}
                </Link>
              </Td>
              <Td>
                <StatusBadge tone={v.status === "published" ? "green" : "amber"}>{label("versionStatus", v.status)}</StatusBadge>
              </Td>
              <Td className="num">{v.fieldCount == null ? "—" : toFaDigits(v.fieldCount)}</Td>
              <Td className="num whitespace-nowrap">{v.publishedAt ? formatDateTimeFa(v.publishedAt) : "—"}</Td>
              <Td className="num whitespace-nowrap">{formatDateTimeFa(v.updatedAt)}</Td>
            </Tr>
          ))}
        </Table>
      </Card>
      {manage ? (
        <Card title="اقدام‌ها">
          <div className="flex flex-wrap items-start gap-6">
            {!hasDraft ? <NewDraftButton templateId={t.id} /> : null}
            <TemplateStatusButton id={t.id} status={t.status} />
          </div>
        </Card>
      ) : null}
    </div>
  );
}
