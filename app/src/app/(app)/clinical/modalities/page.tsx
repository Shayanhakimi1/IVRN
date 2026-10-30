import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { listCatalog } from "@/modules/modalities/service";
import { toFaDigits } from "@/shared/dates/jalali";
import { requireUser } from "@/shared/http/guard";
import { NoticeBanner } from "@/ui/banners";
import { Badge, Card, Loading, PageHeader } from "@/ui/components";
import { ModalityIcon } from "@/ui/icons";
import { CreateModalityForm, EditModalityForm, HideModalityButton, ModalityStatusButton } from "@/ui/modalities/modality-forms";
import { rial } from "@/ui/money";

export const metadata: Metadata = { title: "مدالیته‌های درمان" };

export default function ModalitiesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Modalities />
    </Suspense>
  );
}

const range = (min?: number, max?: number) =>
  min === undefined && max === undefined ? "—" : `${toFaDigits(min ?? "…")} تا ${toFaDigits(max ?? "…")}`;

type Def = Awaited<ReturnType<typeof listCatalog>>[number];

function Parameters({ d }: { d: Def }) {
  if (d.parameterSchema.length === 0) {
    return <p className="mt-4 text-sm text-ink-muted">پارامتر فنی ندارد؛ فقط فیلدهای ثبت سرویس (عضو هدف، ارزیابی پیشرفت، زمان تمرین و هزینه).</p>;
  }
  return (
    <div className="-mx-5 mt-4 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-md text-right text-sm">
        <thead className="bg-surface text-xs text-ink-muted">
          <tr className="border-y border-line-soft">
            <th scope="col" className="px-5 py-2.5 font-bold sm:px-6">پارامتر</th>
            <th scope="col" className="px-3 py-2.5 font-bold">نوع</th>
            <th scope="col" className="px-3 py-2.5 font-bold">واحد</th>
            <th scope="col" className="px-5 py-2.5 font-bold sm:px-6">بازه یا گزینه‌ها</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">
          {d.parameterSchema.map((p) => (
            <tr key={p.key}>
              <td className="px-5 py-2.5 sm:px-6">{p.labelFa}</td>
              <td className="px-3 py-2.5">{p.type === "number" ? "عددی" : "انتخابی"}</td>
              <td className="ltr px-3 py-2.5 text-start">{p.unit ?? "—"}</td>
              <td className="num px-5 py-2.5 sm:px-6">{p.type === "option" ? (p.options ?? []).map((o) => o.labelFa).join("، ") : range(p.min, p.max)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DefinitionCard({ d, manage }: { d: Def; manage: boolean }) {
  const off = d.hidden || d.status !== "active";
  return (
    <Card className={off ? "opacity-80" : ""}>
      <div className="flex items-start gap-3">
        <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-xl ${off ? "bg-surface-sunk text-ink-faint" : "bg-brand-50 text-brand-600"}`}>
          <ModalityIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-extrabold text-ink">{d.labelFa}</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
            <span>{d.isOwn ? `خدمت این مرکز${d.version > 1 ? ` · نسخه ${toFaDigits(d.version)}` : ""}` : "خدمت پایه‌ی سامانه"}</span>
            <span className="num">{d.usage ? `${toFaDigits(d.usage)} بار ثبت در جلسه‌ها` : "هنوز ثبت نشده"}</span>
            <span className="num">{d.price != null ? `تعرفه: ${rial(d.price)}` : "بدون تعرفه"}</span>
          </p>
        </div>
        {d.status !== "active" ? <Badge>بایگانی</Badge> : d.hidden ? <Badge tone="amber">ارائه نمی‌شود</Badge> : <Badge tone="green">فعال</Badge>}
      </div>
      <Parameters d={d} />
      {manage ? (
        <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-line-soft pt-4">
          {d.isOwn ? (
            <>
              {d.status === "active" ? (
                <details className="w-full">
                  <summary className="cursor-pointer text-sm font-semibold text-brand-700">ویرایش خدمت</summary>
                  <div className="mt-3">
                    <EditModalityForm id={d.id} used={d.usage > 0} initial={{ labelFa: d.labelFa, sortOrder: d.sortOrder, parameterSchema: d.parameterSchema }} />
                  </div>
                </details>
              ) : null}
              <ModalityStatusButton id={d.id} status={d.status} />
            </>
          ) : (
            <HideModalityButton id={d.id} hidden={d.hidden} />
          )}
        </div>
      ) : null}
    </Card>
  );
}

async function Modalities() {
  const ctx = await requireUser();
  if (!can(ctx, "episode.read") && !can(ctx, "template.manage")) redirect("/dashboard");
  const manage = can(ctx, "template.manage");
  const defs = await listCatalog(ctx);
  const active = defs.filter((d) => d.status === "active");
  const archived = defs.filter((d) => d.status !== "active");

  return (
    <div className="space-y-5">
      <PageHeader
        title="مدالیته‌های درمان"
        description="خدمات درمانی قابل ثبت در جلسه، با پارامترها، واحد و بازه‌ی مجاز هر پارامتر. سرور هر مقدار را با همین بازه‌ها اعتبارسنجی می‌کند."
        actions={
          can(ctx, "billing.manage") ? (
            <Link href="/settings/prices" className="btn btn-secondary">
              تعرفه خدمات
            </Link>
          ) : null
        }
      />
      <NoticeBanner title="خدمات پایه و خدمات اختصاصی مرکز">
        بازه‌های پارامتر ۸ خدمت پایه موقت است و منتظر تأیید مسئول بالینی. مرکز می‌تواند خدمت پایه‌ای را که ارائه نمی‌دهد از نوبت‌دهی حذف کند و خدمت اختصاصی خودش را
        بسازد. خدمتی که در جلسه ثبت شده با تغییر پارامتر نسخه‌ی تازه می‌گیرد تا سابقه دست نخورد.
      </NoticeBanner>
      {manage ? (
        <Card title="افزودن خدمت اختصاصی مرکز" description="بعد از افزودن، در نوبت‌دهی و ثبت جلسه قابل انتخاب است.">
          <CreateModalityForm />
        </Card>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {active.map((d) => (
          <DefinitionCard key={d.id} d={d} manage={manage} />
        ))}
      </div>
      {archived.length ? (
        <details className="rounded-[15px] border border-line-soft bg-surface-raised p-5">
          <summary className="cursor-pointer font-bold text-ink">بایگانی ({toFaDigits(archived.length)})</summary>
          <p className="mt-1 text-xs text-ink-muted">نسخه‌های قبلی و خدمات بایگانی‌شده؛ جلسه‌های قبلی همچنان با آن‌ها خوانده می‌شوند.</p>
          <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
            {archived.map((d) => (
              <DefinitionCard key={d.id} d={d} manage={manage} />
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
