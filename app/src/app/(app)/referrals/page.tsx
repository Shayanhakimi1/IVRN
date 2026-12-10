import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getReferralAccess, listReferrals } from "@/modules/referrals/service";
import { REFERRAL_STATUSES } from "@/shared/db/schema/codes";
import { formatDateTimeFa, formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { addDaysIso } from "@/shared/dates/zoned";
import { requireUser } from "@/shared/http/guard";
import { ButtonLink, Card, EmptyState, Loading, PageHeader, PetAvatar, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { ImageIcon, PlusIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { REFERRAL_TONE } from "@/ui/referrals/tone";

export const metadata: Metadata = { title: "ارجاع‌ها" };

export default function ReferralsPage({ searchParams }: PageProps<"/referrals">) {
  return (
    <Suspense fallback={<Loading />}>
      <Referrals searchParams={searchParams} />
    </Suspense>
  );
}

async function Referrals({ searchParams }: { searchParams: PageProps<"/referrals">["searchParams"] }) {
  const ctx = await requireUser();
  // One way: referrers send, physiotherapy centers receive.
  const { canSend: canCreate, canReceive } = await getReferralAccess(ctx);
  if (!canReceive && !canCreate) redirect("/dashboard");
  const sp = await searchParams;
  const box = sp.box === "sent" || !canReceive ? "sent" : "inbox";
  const status = typeof sp.status === "string" && (REFERRAL_STATUSES as readonly string[]).includes(sp.status) ? sp.status : undefined;
  const items = await listReferrals(ctx, { box, status });
  const href = (over: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ box, status, ...over })) if (v) q.set(k, v);
    return `/referrals?${q}`;
  };
  const inbox = box === "inbox";

  return (
    <div>
      <PageHeader
        title={canReceive ? "ارجاع‌ها" : "ارجاع‌های من"}
        description={
          inbox
            ? "بیمارانی که بخش جراحی یا مراکز دیگر برای فیزیوتراپی به این مرکز ارجاع داده‌اند. با پذیرش، پرونده و دوره‌ی درمان ساخته می‌شود."
            : "ارجاع‌هایی که برای فیزیوتراپی فرستاده‌اید و وضعیت هرکدام."
        }
        actions={
          canCreate ? (
            <ButtonLink href="/referrals/new">
              <PlusIcon className="size-4" />
              ارجاع جدید
            </ButtonLink>
          ) : null
        }
      />
      <Card className="p-0! sm:p-0!">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3 sm:px-5">
          {canReceive && canCreate ? (
            <nav aria-label="صندوق ارجاع" className="flex gap-1 rounded-xl bg-surface p-1">
              {(["inbox", "sent"] as const).map((b) => (
                <Link
                  key={b}
                  href={href({ box: b, status: undefined })}
                  aria-current={b === box ? "page" : undefined}
                  className="rounded-lg px-3 py-1.5 text-sm text-ink-muted hover:text-ink aria-[current=page]:bg-white aria-[current=page]:font-bold aria-[current=page]:text-ink aria-[current=page]:shadow-soft"
                >
                  {b === "inbox" ? "دریافتی" : "ارسالی"}
                </Link>
              ))}
            </nav>
          ) : null}
          <nav aria-label="وضعیت ارجاع" className="flex flex-wrap gap-1.5">
            {[undefined, ...REFERRAL_STATUSES].map((st) => (
              <Link
                key={st ?? "all"}
                href={href({ status: st })}
                aria-current={st === status ? "page" : undefined}
                className="rounded-lg border border-line-soft px-3 py-1.5 text-sm text-ink-muted hover:text-ink aria-[current=page]:border-brand-200 aria-[current=page]:bg-brand-50 aria-[current=page]:font-bold aria-[current=page]:text-brand-600"
              >
                {st ? label("referralStatus", st) : "همه"}
              </Link>
            ))}
          </nav>
        </div>
        <div className="px-5 pb-5 sm:px-6">
          {items.length === 0 ? (
            <div className="pt-5">
              <EmptyState
                title={status ? "ارجاعی با این وضعیت نیست" : inbox ? "هنوز ارجاعی به این مرکز نرسیده است" : "هنوز ارجاعی نفرستاده‌اید"}
                action={
                  canCreate && !inbox && !status ? (
                    <ButtonLink href="/referrals/new">ثبت اولین ارجاع</ButtonLink>
                  ) : null
                }
              >
                {inbox && !status ? "ارجاع‌های بخش جراحی و مراکز دیگر اینجا نمایش داده می‌شود." : null}
              </EmptyState>
            </div>
          ) : (
            <Table head={["بیمار", "تشخیص", inbox ? "ارجاع از" : "ارجاع به", "فیزیوتراپیست", "تصاویر", "ارسال", "وضعیت"]}>
              {items.map((r) => (
                <Tr key={r.id}>
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <PetAvatar species={r.species} />
                      <span className="min-w-32">
                        <Link href={`/referrals/${r.id}`} className="font-bold text-ink hover:text-brand-600">
                          {r.petName}
                        </Link>
                        <span className="block text-xs text-ink-faint">{r.ownerName}</span>
                      </span>
                    </span>
                  </Td>
                  <Td className="max-w-56 truncate">{r.diagnosis}</Td>
                  <Td className="whitespace-nowrap">
                    {inbox ? (r.sourceOrganizationId === r.targetOrganizationId ? "بخش جراحی همین مرکز" : r.sourceName) : r.targetName}
                    <span className="block text-xs text-ink-faint">{r.creatorName}</span>
                  </Td>
                  <Td className="whitespace-nowrap">{r.therapistName ?? <span className="text-ink-faint">هر فیزیوتراپیست</span>}</Td>
                  <Td className="whitespace-nowrap">
                    {r.imageCount ? (
                      <span className="inline-flex items-center gap-1 text-ink-soft">
                        <ImageIcon className="size-4" />
                        <span className="num">{toFaDigits(r.imageCount)}</span>
                      </span>
                    ) : (
                      <span className="text-ink-faint">—</span>
                    )}
                  </Td>
                  <Td className="num whitespace-nowrap">{formatDateTimeFa(r.submittedAt)}</Td>
                  <Td>
                    <StatusBadge tone={REFERRAL_TONE[r.status as keyof typeof REFERRAL_TONE] ?? "neutral"} live={r.status === "submitted"}>
                      {label("referralStatus", r.status)}
                    </StatusBadge>
                    {inbox && r.status === "submitted" && r.followupDays && r.followupBaseDate ? (
                      <span className="mt-1 block text-xs text-ink-muted">
                        پیگیری {r.followupDays === 7 ? "۱ هفته" : "۲ هفته"} · <span className="num">{formatJalali(addDaysIso(r.followupBaseDate, r.followupDays))}</span>
                      </span>
                    ) : null}
                  </Td>
                </Tr>
              ))}
            </Table>
          )}
        </div>
      </Card>
    </div>
  );
}
