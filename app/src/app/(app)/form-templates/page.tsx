import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { ensureReadyForms } from "@/modules/templates/ready-forms";
import { listStarterTemplates, listTemplates } from "@/modules/templates/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { requireUser } from "@/shared/http/guard";
import { Badge, Card, EmptyState, Loading, PageHeader, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { label } from "@/ui/labels";
import { StarterForms } from "@/ui/starter-forms";
import { CreateTemplateForm } from "./builder";

export const metadata: Metadata = { title: "فرم‌ساز و نسخه‌ها" };

export default function TemplatesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Templates />
    </Suspense>
  );
}

async function Templates() {
  const ctx = await requireUser();
  if (!can(ctx, "template.manage") && !can(ctx, "episode.read")) redirect("/dashboard");
  const manage = can(ctx, "template.manage");
  if (ctx.organizationId) await ensureReadyForms(ctx);
  const [rows, starters] = await Promise.all([listTemplates(ctx, { includeInactive: manage }), manage ? listStarterTemplates(ctx) : Promise.resolve([])]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="فرم‌ساز و نسخه‌ها"
        description="فرم مشترک و فرم‌های اختصاصی هر مسیر بالینی. پیش‌نویس قابل ویرایش است؛ انتشار یک نسخه‌ی تغییرناپذیر می‌سازد و هر ارزیابی به نسخه‌ی دقیق خودش وصل می‌ماند. پیکربندی فرم هیچ کدی اجرا نمی‌کند."
      />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
        <Card className="p-0! sm:p-0!">
          <div className="px-5 pb-5 sm:px-6">
            {rows.length === 0 ? (
              <div className="pt-5">
                <EmptyState title="هنوز فرمی ساخته نشده است">{manage ? "یکی از «فرم‌های آماده» را وارد کنید یا از کارت «فرم جدید» شروع کنید." : "مدیر مرکز فرم‌های ارزیابی را می‌سازد."}</EmptyState>
              </div>
            ) : (
              <Table head={["فرم", "مسیر", "نسخه‌ی منتشرشده", "پیش‌نویس", "وضعیت", "آخرین تغییر"]}>
                {rows.map((t) => (
                  <Tr key={t.id}>
                    <Td>
                      <Link href={`/form-templates/${t.id}`} className="font-bold text-ink hover:text-brand-600">
                        {t.nameFa}
                      </Link>
                    </Td>
                    <Td>
                      <Badge tone="blue">{label("templateTrack", t.trackCode)}</Badge>
                    </Td>
                    <Td className="num">{t.latestPublished ? `نسخه ${toFaDigits(t.latestPublished.versionNumber)}` : <span className="text-ink-faint">ندارد</span>}</Td>
                    <Td>{t.draft ? <StatusBadge tone="amber">{`نسخه ${toFaDigits(t.draft.versionNumber)}`}</StatusBadge> : "—"}</Td>
                    <Td>
                      <StatusBadge tone={t.status === "active" ? "green" : "neutral"}>{label("templateStatus", t.status)}</StatusBadge>
                    </Td>
                    <Td className="num whitespace-nowrap">{formatDateTimeFa(t.updatedAt)}</Td>
                  </Tr>
                ))}
              </Table>
            )}
          </div>
        </Card>
        {manage ? (
          <div className="space-y-5">
            <Card
              title="فرم‌های آماده"
              description="فرم‌های ارزیابی آماده: مشترک، ارتوپدی، نورولوژی، آرتروز و مدیریت وزن. به‌صورت پیش‌نویس وارد می‌شوند و معیارهایشان هم به‌صورت پیش‌نویس برداشته می‌شود؛ پس از بررسی مسئول بالینی منتشر کنید."
            >
              <StarterForms starters={starters} />
            </Card>
            <Card title="فرم جدید" description="بعد از ساخت، فیلدها را در نسخه‌ی پیش‌نویس اضافه و منتشر کنید.">
              <CreateTemplateForm />
            </Card>
          </div>
        ) : null}
      </div>
    </div>
  );
}
