import Link from "next/link";
import { can } from "@/modules/auth/context";
import { getMe } from "@/modules/auth/service";
import { getOrganizationLogoUrls } from "@/modules/files/service";
import { countUnread, listNotifications } from "@/modules/notifications/service";
import { toFaDigits } from "@/shared/dates/jalali";
import { getAuthContext } from "@/shared/http/request";
import { BellIcon, LogOutIcon, SearchIcon, UserIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { MarkAllReadButton, NotificationList, type NotificationItem } from "@/ui/notifications";
import { logoutAction } from "../actions/auth";
import { MenuButton } from "./shell";

/** Top bar: drawer toggle, global patient search, notifications and the account menu. */
export async function Topbar() {
  const ctx = await getAuthContext();
  const me = ctx ? await getMe(ctx) : null;
  const logo =
    ctx?.organizationId ? (await getOrganizationLogoUrls(ctx.userId, [ctx.organizationId])).get(ctx.organizationId) : undefined;
  const name = me?.user?.fullName ?? "";
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join("‌");
  const [unread, latest] = ctx ? await Promise.all([countUnread(ctx), listNotifications(ctx, { limit: 6 }).then((r) => r.items)]) : [0, []];
  const roleText = ctx?.roleCode ? label("role", ctx.roleCode) : ctx?.isPlatformAdmin ? "مدیر سامانه" : "";

  return (
    <header className="topbar-glass sticky top-0 z-20 border-b border-line-soft bg-white/[0.94] backdrop-blur-md print:hidden">
      <div className="flex h-[66px] items-center gap-3 px-4 sm:px-7">
        <MenuButton />
        {ctx && can(ctx, "patient.read") ? (
          <form action="/patients" role="search" className="relative hidden max-w-95 flex-1 md:block">
            <label htmlFor="global-search" className="sr-only">
              جست‌وجوی بیمار
            </label>
            <SearchIcon className="pointer-events-none absolute inset-s-3 top-1/2 size-4.5 -translate-y-1/2 text-ink-faint" />
            <input
              id="global-search"
              name="q"
              type="search"
              placeholder="جست‌وجوی بیمار، کد پرونده یا صاحب..."
              className="w-full rounded-[10px] border border-line-control bg-surface py-2.5 ps-10 pe-3 text-sm outline-none transition-colors focus:border-brand-200 focus:bg-white focus:ring-4 focus:ring-brand-500/10"
            />
          </form>
        ) : null}
        <div className="flex-1" />
        {ctx && can(ctx, "patient.read") ? (
          <Link href="/patients" className="icon-btn md:hidden" aria-label="جست‌وجوی بیمار">
            <SearchIcon className="size-5" />
          </Link>
        ) : null}
        {ctx ? <NotificationBell unread={unread} items={latest} multiCenter={(me?.memberships.length ?? 0) > 1} /> : null}
        {ctx ? (
          <details data-popover className="account-menu relative">
            <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-xl p-1 hover:bg-surface [&::-webkit-details-marker]:hidden">
              {logo ? (
                // Signed, short-lived private URL — not suitable for next/image optimization.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="" className="size-9 rounded-xl bg-white object-contain ring-1 ring-line-soft" />
              ) : (
                <span aria-hidden className="grid size-9 place-items-center rounded-xl bg-brand-50 text-sm font-bold text-brand-700">
                  {initials || <UserIcon className="size-4" />}
                </span>
              )}
              <span className="hidden max-w-52 leading-tight sm:block">
                <span className="block truncate text-[13px] font-bold text-ink" title={name}>
                  {name}
                </span>
                <span className="block text-xs text-ink-muted">{roleText}</span>
              </span>
            </summary>
            <div className="popover-panel absolute left-0 top-[calc(100%+6px)] z-30 w-56 origin-top-left rounded-xl border border-line-soft bg-white p-1.5 shadow-lift">
              <Link href="/settings/account" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink-soft hover:bg-surface">
                <UserIcon className="size-4" />
                حساب کاربری
              </Link>
              <form action={logoutAction}>
                <button type="submit" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger-50">
                  <LogOutIcon className="size-4" />
                  خروج از حساب
                </button>
              </form>
            </div>
          </details>
        ) : null}
      </div>
    </header>
  );
}

/** Bell with the unread count; the panel lists the latest notifications. */
function NotificationBell({ unread, items, multiCenter }: { unread: number; items: NotificationItem[]; multiCenter: boolean }) {
  return (
    <details data-popover className="relative">
      <summary
        className="icon-btn relative cursor-pointer list-none [&::-webkit-details-marker]:hidden"
        aria-label={unread ? `اعلان‌ها، ${toFaDigits(unread)} خوانده‌نشده` : "اعلان‌ها"}
      >
        <BellIcon className="size-5" />
        {unread ? (
          <span aria-hidden className="num absolute -top-0.5 -end-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
            {unread > 9 ? "۹+" : toFaDigits(unread)}
          </span>
        ) : null}
      </summary>
      <div className="popover-panel absolute left-0 top-[calc(100%+6px)] z-30 w-[min(22rem,calc(100vw-2rem))] origin-top-left max-sm:fixed max-sm:inset-x-3 max-sm:top-[62px] max-sm:w-auto overflow-hidden rounded-xl border border-line-soft bg-white shadow-lift">
        <div className="flex items-center justify-between border-b border-line-soft px-3 py-2.5">
          <p className="text-sm font-bold text-ink">اعلان‌ها</p>
          {unread ? <MarkAllReadButton /> : null}
        </div>
        <div className="max-h-[min(26rem,70vh)] overflow-y-auto">
          <NotificationList items={items} showCenter={multiCenter} />
        </div>
        <Link href="/notifications" className="block border-t border-line-soft px-3 py-2.5 text-center text-xs font-semibold text-brand-700 hover:bg-surface">
          همه‌ی اعلان‌ها
        </Link>
      </div>
    </details>
  );
}
