import type { Metadata } from "next";
import { Suspense } from "react";
import { getOrgSms } from "@/modules/sms/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { NoticeBanner, SectionBanner } from "@/ui/banners";
import { Card, EmptyState, Loading, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { BellIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { SMS_STATUS_TONE } from "@/ui/sms-tone";
import { OrgSmsForm } from "./form";

export const metadata: Metadata = { title: "پیامک‌ها" };

export default function OrgSmsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <OrgSms />
    </Suspense>
  );
}

async function OrgSms() {
  const ctx = await requirePagePermission("org.manage");
  const data = await getOrgSms(ctx);
  return (
    <div className="space-y-6">
      <SectionBanner
        title="پیامک‌ها"
        description="یادآوری نوبت برای صاحب حیوان یک روز پیش از نوبت، و خبر ارجاع‌ها برای مدیر مرکز و درمانگران."
        icon={<BellIcon className="size-6" />}
      />
      {data.active.length === 0 ? (
        <NoticeBanner title="ارسال پیامک هنوز در سامانه فعال نشده است">
          مدیر سامانه پس از تأیید الگوهای پیامک آن را فعال می‌کند. تا آن زمان تنظیمات شما ذخیره می‌شود و پیامکی فرستاده نمی‌شود.
        </NoticeBanner>
      ) : null}
      {!data.phone ? (
        <NoticeBanner tone="warning" title="تلفن مرکز ثبت نشده است">
          پیامک یادآوری شماره‌ی تماس مرکز را برای لغو یا جابه‌جایی نوبت به صاحب حیوان می‌دهد؛ آن را در «مشخصات مرکز» وارد کنید.
        </NoticeBanner>
      ) : null}
      <Card title="ارسال خودکار">
        <OrgSmsForm
          reminders={data.reminders}
          referrals={data.referrals}
          referralFollowup={data.referralFollowup}
          repeatDays={data.referralFollowupRepeatDays}
          maxCount={data.referralFollowupMaxCount}
          clinicians={data.clinicians}
        />
      </Card>
      <Card title="پیامک‌های اخیر مرکز" description="۵۰ پیامک آخر.">
        {data.recent.length === 0 ? (
          <EmptyState title="هنوز پیامکی برای این مرکز ثبت نشده است" />
        ) : (
          <Table head={["زمان", "نوع", "گیرنده", "درباره‌ی", "وضعیت"]}>
            {data.recent.map((m) => (
              <Tr key={m.id}>
                <Td className="num whitespace-nowrap">{formatDateTimeFa(m.createdAt)}</Td>
                <Td className="whitespace-nowrap">{label("smsKind", m.kind)}</Td>
                <Td>
                  {m.name ?? "—"}
                  <span className="ltr num block text-xs text-ink-faint">{toFaDigits(m.mobile)}</span>
                </Td>
                <Td className="text-sm text-ink-soft">
                  {m.kind === "appointment_reminder"
                    ? `${m.args[1]} · ${m.args[2]} ساعت ${m.args[3]}`
                    : m.kind === "referral_followup"
                      ? `${m.args[0]} · ${m.args[1]}`
                      : m.args[0]}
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
