import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { listGoals } from "@/modules/goals/service";
import { GOAL_STATUSES } from "@/shared/db/schema/codes";
import { requirePagePermission } from "@/shared/http/guard";
import { Card, EmptyState, Loading, PageHeader } from "@/ui/components";
import { GoalList } from "@/ui/goals/goal-list";
import { label } from "@/ui/labels";

export const metadata: Metadata = { title: "اهداف و معیارها" };

export default function GoalsPage({ searchParams }: PageProps<"/goals">) {
  return (
    <Suspense fallback={<Loading />}>
      <Goals searchParams={searchParams} />
    </Suspense>
  );
}

async function Goals({ searchParams }: { searchParams: PageProps<"/goals">["searchParams"] }) {
  const ctx = await requirePagePermission("episode.read");
  const sp = await searchParams;
  const status = typeof sp.status === "string" && (GOAL_STATUSES as readonly string[]).includes(sp.status) ? (sp.status as (typeof GOAL_STATUSES)[number]) : undefined;
  const goals = await listGoals(ctx, { status });

  return (
    <div>
      <PageHeader
        title="اهداف درمان"
        description="مقدار پایه و هدف، واحد، جهت بهبود، موعد و وضعیت تحقق هر هدف، کنار آخرین مقدار اندازه‌گیری‌شده‌ی همان معیار. هدف جدید از صفحه‌ی دوره‌ی درمان ثبت می‌شود."
      />
      <Card className="p-0! sm:p-0!">
        <nav aria-label="وضعیت هدف" className="flex flex-wrap gap-1.5 border-b border-line-soft px-4 py-3 sm:px-5">
          {[undefined, ...GOAL_STATUSES].map((st) => (
            <Link
              key={st ?? "all"}
              href={st ? `/goals?status=${st}` : "/goals"}
              aria-current={st === status ? "page" : undefined}
              className="rounded-lg border border-line-soft px-3 py-1.5 text-sm text-ink-muted hover:text-ink aria-[current=page]:border-brand-200 aria-[current=page]:bg-brand-50 aria-[current=page]:font-bold aria-[current=page]:text-brand-700"
            >
              {st ? label("goalStatus", st) : "همه"}
            </Link>
          ))}
        </nav>
        <div className="px-5 pb-5 pt-2 sm:px-6">
          {goals.length === 0 ? (
            <div className="pt-3">
              <EmptyState title={status ? "هدفی با این وضعیت نیست" : "هنوز هدفی ثبت نشده است"}>هدف درمان از صفحه‌ی هر دوره ثبت می‌شود.</EmptyState>
            </div>
          ) : (
            <GoalList goals={goals} canManage={can(ctx, "goal.manage")} showPatient />
          )}
        </div>
      </Card>
    </div>
  );
}
