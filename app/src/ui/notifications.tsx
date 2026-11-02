import { markAllReadAction, openNotificationAction } from "@/app/actions/notifications";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { BuildingIcon, CheckCircleIcon, DownloadIcon, ReferralIcon, UsersIcon } from "./icons";

export type NotificationItem = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  createdAt: Date;
  readAt: Date | null;
  organizationName: string | null;
};

const ICON: Record<string, typeof ReferralIcon> = {
  referral_received: ReferralIcon,
  referral_accepted: CheckCircleIcon,
  referral_declined: ReferralIcon,
  referral_cancelled: ReferralIcon,
  membership_requested: UsersIcon,
  organization_registered: BuildingIcon,
  organization_decided: BuildingIcon,
  export_ready: DownloadIcon,
  clinician_registered: UsersIcon,
  clinician_decided: CheckCircleIcon,
  membership_left: UsersIcon,
};

/** «۵ دقیقه پیش» for the last day, then the Jalali date and time. */
export function timeAgo(d: Date, now = new Date()) {
  const min = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (min < 1) return "همین حالا";
  if (min < 60) return `${toFaDigits(min)} دقیقه پیش`;
  if (min < 24 * 60) return `${toFaDigits(Math.floor(min / 60))} ساعت پیش`;
  return formatDateTimeFa(d);
}

/** Each item is a small form: opening marks it read and follows the link (works without JS). */
export function NotificationList({ items, showCenter = false }: { items: NotificationItem[]; showCenter?: boolean }) {
  if (items.length === 0) return <p className="px-3 py-6 text-center text-sm text-ink-muted">اعلانی ندارید.</p>;
  return (
    <ul className="divide-y divide-line-soft">
      {items.map((n) => {
        const Icon = ICON[n.kind] ?? ReferralIcon;
        const unread = !n.readAt;
        return (
          <li key={n.id}>
            <form action={openNotificationAction.bind(null, n.id, n.href)}>
              <button type="submit" className={`flex w-full items-start gap-3 px-3 py-3 text-start transition-colors hover:bg-surface ${unread ? "bg-brand-50/50" : ""}`}>
                <span aria-hidden className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${unread ? "bg-brand-100 text-brand-700" : "bg-surface-sunk text-ink-faint"}`}>
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm ${unread ? "font-bold text-ink" : "text-ink-soft"}`}>
                    {unread ? <span className="sr-only">خوانده‌نشده: </span> : null}
                    {n.title}
                  </span>
                  {n.body ? <span className="mt-0.5 line-clamp-2 block text-xs text-ink-muted">{n.body}</span> : null}
                  <span className="num mt-1 block text-[11px] text-ink-faint">
                    {timeAgo(n.createdAt)}
                    {showCenter && n.organizationName ? ` · ${n.organizationName}` : ""}
                  </span>
                </span>
                {unread ? <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-brand-600" /> : null}
              </button>
            </form>
          </li>
        );
      })}
    </ul>
  );
}

export function MarkAllReadButton() {
  return (
    <form action={markAllReadAction}>
      <button type="submit" className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50">
        خواندن همه
      </button>
    </form>
  );
}
