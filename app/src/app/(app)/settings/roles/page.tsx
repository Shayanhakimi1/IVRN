import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Fragment, Suspense } from "react";
import { can } from "@/modules/auth/context";
import { PLATFORM_ADMIN_PERMISSIONS, ROLE_PERMISSIONS, type Permission } from "@/modules/auth/permissions";
import { clinicalEvaluationEnabled } from "@/shared/config/features";
import { ROLE_CODES } from "@/shared/db/schema/codes";
import { requireUser } from "@/shared/http/guard";
import { NoticeBanner } from "@/ui/banners";
import { Card, Loading, PageHeader } from "@/ui/components";
import { CheckCircleIcon } from "@/ui/icons";
import { label } from "@/ui/labels";

export const metadata: Metadata = { title: "نقش‌ها و مجوزها" };

const GROUPS: { title: string; items: Permission[] }[] = [
  { title: "سازمان و دسترسی", items: ["org.manage", "member.manage", "audit.read", "platform.org.approve", "platform.account.review", "platform.exercise.manage", "platform.sms.manage"] },
  { title: "بیمار و دوره درمان", items: ["owner.read", "owner.write", "patient.read", "patient.write", "episode.read", "episode.manage", "record.delete"] },
  { title: "نوبت، جلسه و تمرین", items: ["session.schedule", "session.record", "session.finalize", "session.override_overlap", "home_exercise.manage"] },
  // Clinical evaluation is held back (src/shared/config/features.ts): its permissions are not listed.
  ...(clinicalEvaluationEnabled()
    ? [{ title: "ارزیابی، اهداف و فرم‌ها", items: ["assessment.create", "assessment.finalize", "assessment.amend", "goal.manage", "template.manage", "template.publish"] as Permission[] }]
    : []),
  { title: "فایل، گزارش و خروجی", items: ["file.upload", "file.read", "report.view", "report.export", "export.research"] },
];

export default function RolesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Roles />
    </Suspense>
  );
}

async function Roles() {
  const ctx = await requireUser();
  if (!can(ctx, "member.manage") && !can(ctx, "org.manage")) redirect("/dashboard");
  const columns = [
    ...ROLE_CODES.map((r) => ({ key: r, text: label("role", r), perms: new Set<Permission>(ROLE_PERMISSIONS[r]) })),
    { key: "platform", text: "مدیر سامانه", perms: new Set<Permission>(PLATFORM_ADMIN_PERMISSIONS) },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="نقش‌ها و مجوزها"
        description="هر نقش فقط مجموعه‌ای از مجوزهای قابل آزمون است. سرور همین مجوزها را در هر درخواست بررسی می‌کند؛ پنهان‌شدن دکمه در صفحه کنترل امنیتی نیست."
      />
      <NoticeBanner title="این جدول فقط‌خواندنی است">
        نقش هر عضو را در «کاربران و عضویت» تعیین کنید. تغییر خود مجموعه‌ی مجوزها تصمیم محصول است و فعلاً در کد ثابت است. مدیر سامانه به‌طور پیش‌فرض به پرونده‌های بالینی دسترسی ندارد.
      </NoticeBanner>
      {/* Phone: one disclosure per role with the permissions it has; the full matrix from md up. */}
      <div className="space-y-3 md:hidden">
        {columns.map((c) => (
          <details key={c.key} className="group rounded-[15px] border border-line-soft bg-surface-raised shadow-soft">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5">
              <span className="font-bold text-ink">{c.text}</span>
              <span className="num text-xs text-ink-muted">{c.perms.size.toLocaleString("fa-IR")} مجوز</span>
            </summary>
            <div className="border-t border-line-soft px-4 pb-4">
              {GROUPS.map((g) => {
                const own = g.items.filter((p) => c.perms.has(p));
                return own.length ? (
                  <div key={g.title} className="mt-3">
                    <p className="text-xs font-extrabold text-ink-soft">{g.title}</p>
                    <ul className="mt-1.5 space-y-1.5">
                      {own.map((p) => (
                        <li key={p} className="flex items-start gap-2 text-sm text-ink">
                          <CheckCircleIcon className="mt-0.5 size-4 shrink-0 text-brand-600" />
                          {label("permission", p)}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null;
              })}
              {c.perms.size === 0 ? <p className="mt-3 text-sm text-ink-muted">مجوزی ندارد.</p> : null}
            </div>
          </details>
        ))}
      </div>
      <Card className="hidden p-0! sm:p-0! md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-right text-sm">
            <caption className="sr-only">ماتریس نقش و مجوز</caption>
            <thead className="bg-[#fafbfd] text-xs text-ink-muted">
              <tr className="border-b border-line-soft">
                <th scope="col" className="sticky right-0 bg-[#fafbfd] px-5 py-3 font-bold">
                  مجوز
                </th>
                {columns.map((c) => (
                  <th key={c.key} scope="col" className="px-2 py-3 text-center font-bold">
                    {c.text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {GROUPS.map((g) => (
                <Fragment key={g.title}>
                  <tr className="border-b border-line-soft bg-surface">
                    <th scope="rowgroup" colSpan={columns.length + 1} className="px-5 py-2 text-xs font-extrabold text-ink-soft">
                      {g.title}
                    </th>
                  </tr>
                  {g.items.map((p) => (
                    <tr key={p} className="border-b border-line-soft last:border-0 hover:bg-[#f8fcfa]">
                      <th scope="row" className="sticky right-0 bg-white px-5 py-2.5 text-start font-normal">
                        <span className="block text-ink">{label("permission", p)}</span>
                        <span className="ltr block text-start font-mono text-[11px] text-ink-faint">{p}</span>
                      </th>
                      {columns.map((c) => (
                        <td key={c.key} className="px-2 py-2.5 text-center">
                          {c.perms.has(p) ? (
                            <CheckCircleIcon className="mx-auto size-5 text-brand-600" />
                          ) : (
                            <span aria-hidden className="text-ink-faint">
                              —
                            </span>
                          )}
                          <span className="sr-only">{c.perms.has(p) ? "دارد" : "ندارد"}</span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
