import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getMe } from "@/modules/auth/service";
import { countUnread, listNotifications } from "@/modules/notifications/service";
import { toFaDigits } from "@/shared/dates/jalali";
import { requireUser } from "@/shared/http/guard";
import { Card, Loading, PageHeader } from "@/ui/components";
import { MarkAllReadButton, NotificationList } from "@/ui/notifications";

export const metadata: Metadata = { title: "اعلان‌ها" };

export default function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  return (
    <Suspense fallback={<Loading />}>
      <Notifications searchParams={searchParams} />
    </Suspense>
  );
}

async function Notifications({ searchParams }: { searchParams: PageProps<"/notifications">["searchParams"] }) {
  const ctx = await requireUser();
  const sp = await searchParams;
  const unreadOnly = sp.filter === "unread";
  const before = typeof sp.before === "string" ? sp.before : undefined;
  const [list, unread, me] = await Promise.all([listNotifications(ctx, { unread: unreadOnly || undefined, before, limit: 30 }), countUnread(ctx), getMe(ctx)]);
  const tab = (value: string | undefined, text: string) => (
    <Link
      href={value ? `/notifications?filter=${value}` : "/notifications"}
      aria-current={(value === "unread") === unreadOnly ? "page" : undefined}
      className="rounded-lg px-3 py-1.5 text-sm text-ink-muted hover:text-ink aria-[current=page]:bg-white aria-[current=page]:font-bold aria-[current=page]:text-ink aria-[current=page]:shadow-soft"
    >
      {text}
    </Link>
  );
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="اعلان‌ها" description="ارجاع‌های تازه، تصمیم‌ها و درخواست‌های عضویت. با باز کردن هر اعلان، خوانده می‌شود." />
      <Card className="p-0! sm:p-0!">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3">
          <nav aria-label="فیلتر اعلان‌ها" className="flex gap-1 rounded-xl bg-surface p-1">
            {tab(undefined, "همه")}
            {tab("unread", unread ? `خوانده‌نشده (${toFaDigits(unread)})` : "خوانده‌نشده")}
          </nav>
          {unread ? <MarkAllReadButton /> : null}
        </div>
        <NotificationList items={list.items} showCenter={me.memberships.length > 1} />
        {list.nextBefore ? (
          <div className="border-t border-line-soft p-4 text-center">
            <Link href={`/notifications?${new URLSearchParams({ ...(unreadOnly ? { filter: "unread" } : {}), before: list.nextBefore })}`} className="btn btn-secondary">
              اعلان‌های قدیمی‌تر
            </Link>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
