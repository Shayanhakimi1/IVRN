import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listAuditLogs } from "@/modules/audit/service";
import { AUDIT_OUTCOMES } from "@/shared/db/schema/codes";
import { formatDateTimeFa, todayIso } from "@/shared/dates/jalali";
import { addDaysIso } from "@/shared/dates/zoned";
import { requirePagePermission } from "@/shared/http/guard";
import { Card, EmptyState, Loading, PageHeader, StatusBadge, Table, Td, Tr } from "@/ui/components";

export const metadata: Metadata = { title: "ممیزی فعالیت‌ها" };

/** Persian names for audit actions; unknown codes are shown as-is (LTR). */
const ACTIONS: Record<string, string> = {
  "auth.login": "ورود",
  "auth.logout": "خروج",
  "auth.switch_organization": "تغییر سازمان فعال",
  "auth.password.change": "تغییر رمز",
  "auth.password.reset": "بازنشانی رمز",
  "auth.password.reset_link": "ساخت لینک بازنشانی رمز",
  "patient.create": "ایجاد پرونده بیمار",
  "patient.update": "ویرایش پرونده بیمار",
  "patient.view": "مشاهده پرونده بیمار",
  "owner.update": "ویرایش سرپرست",
  "episode.create": "ایجاد دوره درمان",
  "episode.update": "ویرایش دوره درمان",
  "episode.view": "مشاهده دوره درمان",
  "session.schedule": "ثبت نوبت",
  "session.schedule.override_overlap": "ثبت نوبت با تأیید تداخل",
  "session.reschedule.override_overlap": "تغییر زمان با تأیید تداخل",
  "session.cancelled": "لغو نوبت",
  "session.no_show": "ثبت عدم مراجعه",
  "session.complete": "ثبت انجام جلسه",
  "session.amend": "اصلاح جلسه‌ی نهایی‌شده",
  "session.modality_add": "افزودن خدمت به جلسه",
  "session.amend.modality_add": "افزودن خدمت (اصلاحیه)",
  "session.modality_update": "ویرایش خدمت جلسه",
  "session.amend.modality_update": "ویرایش خدمت (اصلاحیه)",
  "episode.status.active": "فعال‌سازی دوره",
  "episode.status.paused": "توقف موقت دوره",
  "episode.status.discharged": "ترخیص دوره",
  "clinician.register": "ثبت‌نام درمانگر",
  "membership.approve": "تأیید عضویت",
  "membership.disable": "غیرفعال‌سازی عضویت",
  "membership.update": "تغییر نقش یا شعبه‌ی عضو",
  "organization.register": "ثبت مرکز",
  "organization.approve": "تأیید مرکز",
  "organization.reject": "رد مرکز",
  "organization.suspend": "تعلیق مرکز",
  "session.reschedule": "تغییر زمان نوبت",
  "session.record": "ثبت جلسه",
  "session.finalize": "نهایی‌سازی جلسه",
  "session.view": "مشاهده جلسه",
  "session.modality_delete": "حذف خدمت جلسه",
  "home_exercise.prescribe": "تجویز تمرین در منزل",
  "home_exercise.stop": "توقف تمرین",
  "home_exercise.delete": "حذف تمرین",
  "membership.request": "درخواست عضویت",
  "member.profile.view": "مشاهده پروفایل عضو",
  "organization.update": "ویرایش مشخصات مرکز",
  "organization.logo.set": "تغییر لوگو",
  "organization.logo.remove": "حذف لوگو",
  "facility.create": "ایجاد شعبه",
  "facility.update": "ویرایش شعبه",
  "file.upload": "بارگذاری فایل",
  "file.delete": "حذف فایل",
};

const CATEGORIES = [
  { value: "patient.", label: "پرونده بیمار" },
  { value: "episode.", label: "دوره درمان" },
  { value: "session.", label: "جلسه و نوبت" },
  { value: "home_exercise.", label: "تمرین در منزل" },
  { value: "auth.", label: "ورود و حساب" },
  { value: "membership.", label: "عضویت" },
  { value: "member.", label: "پروفایل اعضا" },
  { value: "organization.", label: "مرکز" },
  { value: "facility.", label: "شعبه" },
  { value: "file.", label: "فایل" },
];

/** Long identifiers are shortened in the table; the full id stays in the database. */
const shortId = (v: string) => (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(v) ? `${v.slice(0, 8)}…` : v);

const OUTCOME = { success: ["موفق", "green"], denied: ["رد دسترسی", "red"], failure: ["ناموفق", "amber"] } as const;
const RANGES = [
  { value: "1", label: "امروز" },
  { value: "7", label: "۷ روز اخیر" },
  { value: "30", label: "۳۰ روز اخیر" },
  { value: "90", label: "۹۰ روز اخیر" },
];

export default function AuditPage({ searchParams }: PageProps<"/audit">) {
  return (
    <Suspense fallback={<Loading />}>
      <Audit searchParams={searchParams} />
    </Suspense>
  );
}

async function Audit({ searchParams }: { searchParams: PageProps<"/audit">["searchParams"] }) {
  const ctx = await requirePagePermission("audit.read");
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const range = RANGES.some((r) => r.value === sp.range) ? str(sp.range) : "7";
  const category = CATEGORIES.some((c) => c.value === sp.category) ? str(sp.category) : "";
  const outcome = (AUDIT_OUTCOMES as readonly string[]).includes(str(sp.outcome)) ? (str(sp.outcome) as (typeof AUDIT_OUTCOMES)[number]) : undefined;
  const cursor = str(sp.cursor) || undefined;
  const today = todayIso();
  const result = await listAuditLogs(ctx, { from: addDaysIso(today, -(Number(range) - 1)), to: today, action: category || undefined, outcome, cursor });
  const items = result.items;
  const query = (over: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ range, category, outcome, ...over })) if (v) q.set(k, v);
    return `/audit?${q}`;
  };

  return (
    <div>
      <PageHeader
        title="ممیزی فعالیت‌ها"
        description="ردپای رویدادهای حساس این مرکز: چه کسی، چه زمانی، چه کاری کرد و نتیجه چه بود. رمز، توکن و متن پرونده هرگز در ممیزی ذخیره نمی‌شود."
      />
      <Card className="p-0! sm:p-0!">
        <form className="flex flex-wrap items-end gap-3 border-b border-line-soft px-4 py-3 sm:px-5">
          <label className="text-sm">
            <span className="mb-1 block text-xs font-bold text-ink-muted">بازه</span>
            <select name="range" defaultValue={range} className="rounded-lg border border-line-control bg-white px-2.5 py-1.5">
              {RANGES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-bold text-ink-muted">نوع عملیات</span>
            <select name="category" defaultValue={category} className="rounded-lg border border-line-control bg-white px-2.5 py-1.5">
              <option value="">همه</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-bold text-ink-muted">نتیجه</span>
            <select name="outcome" defaultValue={outcome ?? ""} className="rounded-lg border border-line-control bg-white px-2.5 py-1.5">
              <option value="">همه</option>
              {AUDIT_OUTCOMES.map((o) => (
                <option key={o} value={o}>
                  {OUTCOME[o][0]}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-secondary min-h-9 px-4 text-sm">اعمال فیلتر</button>
        </form>
        <div className="px-5 pb-5 sm:px-6">
          {items.length === 0 ? (
            <div className="pt-5">
              <EmptyState title="رویدادی در این بازه پیدا نشد">بازه‌ی زمانی بزرگ‌تری انتخاب کنید یا فیلترها را بردارید.</EmptyState>
            </div>
          ) : (
            <Table head={["زمان", "کاربر", "عملیات", "موجودیت", "نتیجه", "دلیل / جزئیات"]}>
              {items.map((r) => {
                const [outText, tone] = OUTCOME[r.outcome as keyof typeof OUTCOME] ?? [r.outcome, "neutral"];
                const meta = Object.entries((r.metadata ?? {}) as Record<string, unknown>);
                return (
                  <Tr key={r.id}>
                    <Td className="num whitespace-nowrap">{formatDateTimeFa(r.occurredAt)}</Td>
                    <Td className="whitespace-nowrap">{r.actorName ?? "—"}</Td>
                    <Td>
                      {ACTIONS[r.action] ?? <span className="ltr font-mono text-xs">{r.action}</span>}
                      {ACTIONS[r.action] ? <span className="ltr block font-mono text-[11px] text-ink-faint">{r.action}</span> : null}
                    </Td>
                    <Td>
                      {r.entityType ? <span className="ltr font-mono text-xs">{r.entityType}</span> : "—"}
                      {r.entityId ? <span className="ltr block font-mono text-[11px] text-ink-faint">{r.entityId.slice(0, 8)}…</span> : null}
                    </Td>
                    <Td>
                      <StatusBadge tone={tone}>{outText}</StatusBadge>
                    </Td>
                    <Td className="max-w-80 whitespace-normal text-xs">
                      {r.reason ? <span className="block text-ink">{r.reason}</span> : null}
                      {meta.length ? (
                        <span className="ltr block text-start font-mono text-[11px] text-ink-faint">
                          {meta.map(([k, v]) => `${k}=${shortId(String(v))}`).join(" · ")}
                        </span>
                      ) : null}
                      {!r.reason && !meta.length ? "—" : null}
                    </Td>
                  </Tr>
                );
              })}
            </Table>
          )}
          {result.nextCursor ? (
            <div className="mt-5 text-center">
              <Link href={query({ cursor: result.nextCursor })} className="btn btn-secondary">
                رویدادهای قدیمی‌تر
              </Link>
            </div>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
