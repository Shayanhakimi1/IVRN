import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listAssessments } from "@/modules/assessments/service";
import { ASSESSMENT_KINDS, ASSESSMENT_STATUSES } from "@/shared/db/schema/codes";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { Badge, Card, EmptyState, Loading, PageHeader, PetAvatar, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { label } from "@/ui/labels";

export const metadata: Metadata = { title: "ارزیابی‌های بالینی" };

export default function AssessmentsPage({ searchParams }: PageProps<"/assessments">) {
  return (
    <Suspense fallback={<Loading />}>
      <Assessments searchParams={searchParams} />
    </Suspense>
  );
}

async function Assessments({ searchParams }: { searchParams: PageProps<"/assessments">["searchParams"] }) {
  const ctx = await requirePagePermission("episode.read");
  const sp = await searchParams;
  const pick = <T extends string>(v: unknown, allowed: readonly T[]) => (typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);
  const status = pick(sp.status, ASSESSMENT_STATUSES);
  const kind = pick(sp.kind, ASSESSMENT_KINDS);
  const cursor = typeof sp.cursor === "string" ? sp.cursor : undefined;
  const result = await listAssessments(ctx, { status, kind, cursor });
  const href = (over: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ status, kind, ...over })) if (v) q.set(k, v);
    return q.size ? `/assessments?${q}` : "/assessments";
  };

  return (
    <div>
      <PageHeader
        title="ارزیابی‌های بالینی"
        description="ارزیابی اولیه، دوره‌ای، ترخیص و کوتاه جلسه. هر ارزیابی به نسخه‌ی دقیق فرم وصل است؛ ارزیابی نهایی فقط با اصلاحیه‌ی دلیل‌دار تغییر می‌کند. ارزیابی جدید از صفحه‌ی دوره‌ی درمان شروع می‌شود."
      />
      <Card className="p-0! sm:p-0!">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3 sm:px-5">
          <nav aria-label="وضعیت" className="flex flex-wrap gap-1.5">
            {[undefined, ...ASSESSMENT_STATUSES].map((st) => (
              <Link
                key={st ?? "all"}
                href={href({ status: st, cursor: undefined })}
                aria-current={st === status ? "page" : undefined}
                className="rounded-lg border border-line-soft px-3 py-1.5 text-sm text-ink-muted hover:text-ink aria-[current=page]:border-brand-200 aria-[current=page]:bg-brand-50 aria-[current=page]:font-bold aria-[current=page]:text-brand-700"
              >
                {st ? label("assessmentStatus", st) : "همه"}
              </Link>
            ))}
          </nav>
          <form className="flex items-center gap-2">
            {status ? <input type="hidden" name="status" value={status} /> : null}
            <label htmlFor="kind-filter" className="text-sm text-ink-muted">
              نوع
            </label>
            <select id="kind-filter" name="kind" defaultValue={kind ?? ""} className="rounded-lg border border-line-control bg-white px-2.5 py-1.5 text-sm">
              <option value="">همه</option>
              {ASSESSMENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {label("assessmentKind", k)}
                </option>
              ))}
            </select>
            <button className="btn btn-secondary min-h-9 px-3 text-sm">اعمال</button>
          </form>
        </div>
        <div className="px-5 pb-5 sm:px-6">
          {result.items.length === 0 ? (
            <div className="pt-5">
              <EmptyState title={status || kind ? "ارزیابی‌ای با این فیلتر نیست" : "هنوز ارزیابی‌ای ثبت نشده است"}>
                ارزیابی از صفحه‌ی هر دوره‌ی درمان با دکمه‌ی «ارزیابی جدید» شروع می‌شود.
              </EmptyState>
            </div>
          ) : (
            <Table head={["بیمار", "نوع", "فرم و نسخه", "مسیر", "ارزیاب", "زمان ارزیابی", "وضعیت"]}>
              {result.items.map((a) => (
                <Tr key={a.id}>
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <PetAvatar species={a.speciesCode} />
                      <span className="min-w-32">
                        <Link href={`/assessments/${a.id}`} className="font-bold text-ink hover:text-brand-600">
                          {a.patientName}
                        </Link>
                        <span className="ltr num block text-xs text-ink-faint">{a.patientCode}</span>
                      </span>
                    </span>
                  </Td>
                  <Td>{label("assessmentKind", a.kind)}</Td>
                  <Td>
                    {a.templateName}
                    <span className="num block text-xs text-ink-muted">نسخه {toFaDigits(a.versionNumber)}</span>
                  </Td>
                  <Td>
                    <StatusBadge tone="blue">{label("track", a.primaryTrack)}</StatusBadge>
                  </Td>
                  <Td className="whitespace-nowrap">{a.assessorName}</Td>
                  <Td className="num whitespace-nowrap">{formatDateTimeFa(a.assessedAt)}</Td>
                  <Td>
                    <span className="flex flex-wrap gap-1">
                      <StatusBadge tone={a.status === "finalized" ? "green" : "amber"}>{label("assessmentStatus", a.status)}</StatusBadge>
                      {a.amendmentCount ? <Badge tone="purple">{toFaDigits(a.amendmentCount)} اصلاحیه</Badge> : null}
                    </span>
                  </Td>
                </Tr>
              ))}
            </Table>
          )}
          {result.nextCursor ? (
            <div className="mt-5 text-center">
              <Link href={href({ cursor: result.nextCursor })} className="btn btn-secondary">
                موارد بیشتر
              </Link>
            </div>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
