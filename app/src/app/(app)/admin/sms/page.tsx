import type { Metadata } from "next";
import { Suspense } from "react";
import { getSmsAdmin } from "@/modules/sms/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { NoticeBanner, SectionBanner } from "@/ui/banners";
import { Card, EmptyState, Loading, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { BellIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { SMS_STATUS_TONE } from "@/ui/sms-tone";
import { SmsTemplatesForm, TestSmsForm } from "./forms";

export const metadata: Metadata = { title: "پیامک‌ها" };

export default function AdminSmsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AdminSms />
    </Suspense>
  );
}

async function AdminSms() {
  const ctx = await requirePagePermission("platform.sms.manage");
  const data = await getSmsAdmin(ctx);
  const n = (s: string) => toFaDigits(data.last30[s] ?? 0);
  return (
    <div className="space-y-6">
      <SectionBanner
        title="پیامک‌ها"
        description="الگوهای ملی پیامک، ارسال آزمایشی و گزارش پیامک‌های همه‌ی مراکز. متن پیامک‌ها هیچ اطلاعات بالینی ندارد."
        icon={<BellIcon className="size-6" />}
        actions={
          <StatusBadge tone={data.provider.configured ? "green" : "amber"}>{data.provider.configured ? "سرویس پیامک وصل است" : "سرویس پیامک تنظیم نشده"}</StatusBadge>
        }
      />

      {!data.provider.configured ? (
        <NoticeBanner tone="warning" title="نام کاربری و رمز ملی پیامک روی سرور ثبت نشده است">
          تا ثبت آن‌ها هیچ پیامکی ارسال نمی‌شود و پیامک‌ها با وضعیت «ارسال نشد» در گزارش می‌مانند. این اطلاعات در فایل تنظیمات سرور ثبت می‌شود، نه در این صفحه.
        </NoticeBanner>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat title="اعتبار حساب" value={data.credit ? toFaDigits(Math.floor(Number(data.credit)).toLocaleString("en-US")) : "—"} note={data.provider.configured ? "از پنل ملی پیامک" : "سرویس وصل نیست"} />
        <Stat title="ارسال‌شده" value={n("sent")} note="۳۰ روز اخیر" />
        <Stat title="ناموفق" value={n("failed")} note="۳۰ روز اخیر" />
        <Stat title="ارسال‌نشده" value={n("skipped")} note="بدون الگو، خاموش یا بدون سرویس" />
      </div>

      <Card title="الگوهای پیامک" description="هر متن را عیناً در پنل ملی پیامک (خط خدماتی اشتراکی) به‌عنوان الگو ثبت کنید و پس از تأیید، کد الگو را اینجا وارد کنید. {۰}، {۱}… متغیرها هستند.">
        <SmsTemplatesForm templates={data.templates} />
      </Card>

      <Card title="ارسال آزمایشی" description="یک پیامک با داده‌ی نمونه به شماره‌ی شما فرستاده می‌شود تا الگو و اتصال بررسی شود.">
        <TestSmsForm kinds={data.templates.map((t) => ({ value: t.kind, label: t.title }))} />
      </Card>

      <Card title="آخرین پیامک‌ها" description="۵۰ پیامک آخر همه‌ی مراکز.">
        {data.recent.length === 0 ? (
          <EmptyState title="هنوز پیامکی ثبت نشده است" />
        ) : (
          <Table head={["زمان", "مرکز", "نوع", "گیرنده", "وضعیت"]}>
            {data.recent.map((m) => (
              <Tr key={m.id}>
                <Td className="num whitespace-nowrap">{formatDateTimeFa(m.createdAt)}</Td>
                <Td>{m.organizationName ?? "آزمایشی"}</Td>
                <Td className="whitespace-nowrap">{label("smsKind", m.kind)}</Td>
                <Td>
                  {m.name ?? "—"}
                  <span className="ltr num block text-xs text-ink-faint">{toFaDigits(m.mobile)}</span>
                </Td>
                <Td>
                  <StatusBadge tone={SMS_STATUS_TONE[m.status as keyof typeof SMS_STATUS_TONE] ?? "neutral"}>{label("smsStatus", m.status)}</StatusBadge>
                  {m.error && m.status !== "sent" ? <span className="mt-1 block max-w-64 text-xs text-ink-muted">{m.error}</span> : null}
                </Td>
              </Tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}

function Stat({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <div className="rounded-[15px] border border-line-soft bg-surface-raised px-4 py-4 shadow-soft">
      <p className="text-xs text-ink-muted">{title}</p>
      <p className="num mt-0.5 text-2xl font-extrabold text-ink">{value}</p>
      <p className="mt-1 text-xs text-[#168674]">{note}</p>
    </div>
  );
}
