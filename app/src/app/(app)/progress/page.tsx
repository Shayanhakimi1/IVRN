import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listProgressOverview } from "@/modules/progress/service";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { Card, EmptyState, Loading, PageHeader, PetAvatar, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { label } from "@/ui/labels";

export const metadata: Metadata = { title: "روند بهبود" };

export default function ProgressPage({ searchParams }: PageProps<"/progress">) {
  return (
    <Suspense fallback={<Loading />}>
      <Progress searchParams={searchParams} />
    </Suspense>
  );
}

async function Progress({ searchParams }: { searchParams: PageProps<"/progress">["searchParams"] }) {
  const ctx = await requirePagePermission("episode.read");
  const sp = await searchParams;
  const therapist = ctx.roleCode === "clinician" || ctx.roleCode === "assistant";
  const mine = sp.who === "all" ? false : sp.who === "mine" || therapist;
  const rows = await listProgressOverview(ctx, { mine });
  const tab = (who: "mine" | "all", text: string) => (
    <Link
      href={`/progress?who=${who}`}
      aria-current={(who === "mine") === mine ? "page" : undefined}
      className="rounded-lg px-3 py-1.5 text-sm text-ink-muted hover:text-ink aria-[current=page]:bg-white aria-[current=page]:font-bold aria-[current=page]:text-ink aria-[current=page]:shadow-soft"
    >
      {text}
    </Link>
  );

  return (
    <div>
      <PageHeader
        title="روند بهبود"
        description="دوره‌های فعال با خلاصه‌ی تغییر معیارها و اهداف. جزئیات و نمودار هر معیار در صفحه‌ی دوره‌ی درمان است."
      />
      <Card className="p-0! sm:p-0!">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3 sm:px-5">
          <nav aria-label="دوره‌ها" className="flex gap-1 rounded-xl bg-surface p-1">
            {tab("mine", "بیماران من")}
            {tab("all", "همه‌ی مرکز")}
          </nav>
          <p className="text-xs text-ink-muted">«بهبود» و «بدتر شده» یعنی تغییر عددی از اولین اندازه‌گیری، در جهت تعریف‌شده‌ی معیار.</p>
        </div>
        <div className="px-5 pb-5 sm:px-6">
          {rows.length === 0 ? (
            <div className="pt-5">
              <EmptyState title={mine ? "دوره‌ی فعالی با مسئولیت شما نیست" : "دوره‌ی فعالی نیست"} />
            </div>
          ) : (
            <Table head={["بیمار", "مسیر و تشخیص", "معیارها", "اهداف", "آخرین اندازه‌گیری", "درمانگر"]}>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <PetAvatar species={r.species} />
                      <span>
                        <Link href={`/episodes/${r.id}#progress`} className="font-bold text-ink hover:text-brand-600">
                          {r.patientName}
                        </Link>
                        <span className="ltr num block text-xs text-ink-faint">{r.patientCode}</span>
                      </span>
                    </span>
                  </Td>
                  <Td className="max-w-60">
                    <StatusBadge tone="blue">{label("track", r.track)}</StatusBadge>
                    <span className="mt-1 block truncate text-xs text-ink-muted">{r.diagnosis}</span>
                  </Td>
                  <Td className="whitespace-nowrap">
                    {r.measures === 0 ? (
                      <span className="text-ink-faint">بدون اندازه‌گیری</span>
                    ) : (
                      <span className="num flex flex-wrap gap-1.5">
                        {r.improved ? <StatusBadge tone="green">{toFaDigits(r.improved)} بهبود</StatusBadge> : null}
                        {r.worsened ? <StatusBadge tone="amber">{toFaDigits(r.worsened)} بدتر</StatusBadge> : null}
                        {!r.improved && !r.worsened ? <span className="text-ink-muted">{toFaDigits(r.measures)} معیار</span> : null}
                      </span>
                    )}
                  </Td>
                  <Td className="num whitespace-nowrap">
                    {r.goals ? (
                      <>
                        {toFaDigits(r.goalsReached)} از {toFaDigits(r.goals)} رسیده
                        {r.goalsOverdue ? <span className="block text-xs text-warning">{toFaDigits(r.goalsOverdue)} موعد گذشته</span> : null}
                      </>
                    ) : (
                      <span className="text-ink-faint">بدون هدف</span>
                    )}
                  </Td>
                  <Td className="num whitespace-nowrap">{r.lastMeasured ? formatJalali(r.lastMeasured) : "—"}</Td>
                  <Td className="whitespace-nowrap">{r.clinicianName ?? "—"}</Td>
                </Tr>
              ))}
            </Table>
          )}
        </div>
      </Card>
    </div>
  );
}
