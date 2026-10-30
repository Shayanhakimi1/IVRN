import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { listMeasureDefinitions } from "@/modules/measures/service";
import { getVersion } from "@/modules/templates/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requireUser } from "@/shared/http/guard";
import { NoticeBanner } from "@/ui/banners";
import { Badge, Card, EmptyState, Loading, PageHeader, StatusBadge } from "@/ui/components";
import { label } from "@/ui/labels";
import { DeleteFieldButton, FieldForm, FormPreview, PublishForm, SectionsForm, type BuilderField } from "../../../builder";

export const metadata: Metadata = { title: "فرم‌ساز" };

export default function VersionPage({ params, searchParams }: PageProps<"/form-templates/[id]/versions/[versionId]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Version params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Version({
  params,
  searchParams,
}: {
  params: PageProps<"/form-templates/[id]/versions/[versionId]">["params"];
  searchParams: PageProps<"/form-templates/[id]/versions/[versionId]">["searchParams"];
}) {
  const ctx = await requireUser();
  if (!can(ctx, "template.manage") && !can(ctx, "episode.read")) redirect("/dashboard");
  const { versionId } = await params;
  const sp = await searchParams;
  const { version: v, template: t, fields } = await getVersion(ctx, versionId).catch((e) => {
    if (isAppError(e) && (e.code === "NOT_FOUND" || e.code === "VALIDATION_ERROR")) notFound();
    throw e;
  });
  const editable = v.status === "draft" && can(ctx, "template.manage");
  const crumbs = [
    { href: "/form-templates", text: "فرم‌ساز و نسخه‌ها" },
    { href: `/form-templates/${t.id}`, text: t.nameFa },
  ];
  const header = (
    <PageHeader
      title={`${t.nameFa} · نسخه ${toFaDigits(v.versionNumber)}`}
      description={editable ? "ساختار فیلدها، واحد و گزینه‌ها، الزامی بودن و شرط نمایش. پیش از انتشار بازبینی کنید." : "نمای نسخه‌ی منتشرشده؛ همین snapshot برای ارزیابی‌ها استفاده می‌شود."}
      crumbs={crumbs}
      actions={<StatusBadge tone={v.status === "published" ? "green" : "amber"}>{label("versionStatus", v.status)}</StatusBadge>}
    />
  );

  if (v.status === "published" && v.schemaSnapshot) {
    return (
      <div className="space-y-5">
        {header}
        {sp.published === "1" ? (
          <NoticeBanner tone="success" title="نسخه منتشر شد">
            از این پس ارزیابی‌های جدید این فرم به این نسخه وصل می‌شوند. برای تغییر، نسخه‌ی پیش‌نویس جدید بسازید.
          </NoticeBanner>
        ) : null}
        <NoticeBanner title={`منتشرشده در ${formatDateTimeFa(v.publishedAt)} · ${toFaDigits(v.schemaSnapshot.fields.length)} فیلد`}>
          نسخه‌ی منتشرشده تغییرناپذیر است (در پایگاه داده هم قفل است).
        </NoticeBanner>
        <FormPreview snapshot={v.schemaSnapshot} />
      </div>
    );
  }

  if (!editable) {
    return (
      <div className="space-y-5">
        {header}
        <EmptyState title="این نسخه هنوز پیش‌نویس است">فقط مدیر مرکز پیش‌نویس را می‌بیند و ویرایش می‌کند.</EmptyState>
      </div>
    );
  }

  const measures = (await listMeasureDefinitions(ctx)).map((m) => ({
    value: m.id,
    label: `${m.labelFa} (${m.measureCode} v${m.scaleVersion}${m.status !== "published" ? `، ${label("definitionStatus", m.status)}` : ""}${m.organizationId ? "" : "، پایه"})`,
  }));
  const keys = fields.map((f) => f.fieldKey);
  const asBuilder = (f: (typeof fields)[number]): BuilderField => ({
    ...f,
    requiredRule: f.requiredRule ?? null,
    visibilityRule: f.visibilityRule ?? null,
  });

  return (
    <div className="space-y-5">
      {header}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,1fr)]">
        <div className="space-y-5">
          <Card title={`فیلدها (${toFaDigits(fields.length)})`} description="برای ویرایش هر فیلد آن را باز کنید.">
            {fields.length === 0 ? (
              <EmptyState title="هنوز فیلدی ندارد">از کارت «فیلد جدید» شروع کنید.</EmptyState>
            ) : (
              <ul className="space-y-2">
                {fields.map((f) => (
                  <li key={f.id}>
                    <details className="group rounded-xl border border-line-soft">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
                        <span className="num w-8 text-xs text-ink-faint">{toFaDigits(f.displayOrder)}</span>
                        <span className="font-bold text-ink">{f.labelFa}</span>
                        <span className="ltr font-mono text-[11px] text-ink-faint">{f.fieldKey}</span>
                        <Badge>{label("fieldType", f.dataType)}</Badge>
                        {f.repeatPer !== "none" ? <Badge tone="purple">{label("repeatPer", f.repeatPer)}</Badge> : null}
                        {f.requiredRule ? <Badge tone="amber">{f.requiredRule === true ? "الزامی" : "الزامی شرطی"}</Badge> : null}
                        {f.visibilityRule ? <Badge tone="blue">نمایش شرطی</Badge> : null}
                        <span className="ms-auto text-xs text-ink-muted">{v.sections.find((s) => s.key === f.sectionKey)?.labelFa}</span>
                      </summary>
                      <div className="space-y-4 border-t border-line-soft p-4">
                        <FieldForm versionId={v.id} field={asBuilder(f)} sections={v.sections} otherKeys={keys.filter((k) => k !== f.fieldKey)} measures={measures} />
                        <DeleteFieldButton versionId={v.id} fieldId={f.id} />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <FieldForm versionId={v.id} sections={v.sections} otherKeys={keys} measures={measures} />
          </Card>
        </div>
        <div className="space-y-5 xl:sticky xl:top-24">
          <Card title="بخش‌های فرم" description="کلید بخش لاتین و پایدار است؛ عنوان فارسی در فرم دیده می‌شود.">
            <SectionsForm versionId={v.id} sections={v.sections} />
          </Card>
          <Card title="انتشار" description="انتشار فقط وقتی ممکن است که همه‌ی شرط‌ها به فیلدهای قبلی اشاره کنند و معیارهای بالینی متصل منتشر شده باشند.">
            <PublishForm templateId={t.id} versionId={v.id} />
          </Card>
        </div>
      </div>
    </div>
  );
}
