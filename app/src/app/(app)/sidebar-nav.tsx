"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export type NavItem = { href: string; text: string; icon: ReactNode; soon?: boolean; count?: number; match?: string[] };
export type NavGroup = { title: string; items: NavItem[] };

/** Grouped sidebar navigation; sections without a backend yet are shown, not linked. */
export function SidebarNav({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const isActive = (item: NavItem) =>
    [item.href, ...(item.match ?? [])].some((h) => pathname === h || pathname.startsWith(`${h}/`));

  return (
    <nav aria-label="بخش‌های سامانه" className="flex-1 px-3.5">
      {groups.map((g) => (
        <div key={g.title} className="mt-4 first:mt-5">
          <p className="px-3 pb-1.5 text-xs text-navy-300">{g.title}</p>
          <ul className="space-y-0.5">
            {g.items.map((item) =>
              item.soon ? (
                <li key={item.text}>
                  <span className="side-item opacity-60" aria-disabled="true" title="در به‌روزرسانی بعدی در دسترس خواهد بود">
                    <span className="side-icon">{item.icon}</span>
                    {item.text}
                    <span className="ms-auto whitespace-nowrap rounded-md bg-white/10 px-1.5 text-[10px] text-navy-200">آپدیت بعدی</span>
                  </span>
                </li>
              ) : (
                <li key={item.href}>
                  <Link href={item.href} className="side-item" aria-current={isActive(item) ? "page" : undefined}>
                    <span className="side-icon">{item.icon}</span>
                    {item.text}
                    {item.count ? (
                      <span className="num ms-auto rounded-md bg-amber-400 px-1.5 text-[11px] font-bold text-navy-950">
                        {item.count.toLocaleString("fa-IR")}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ),
            )}
          </ul>
        </div>
      ))}
    </nav>
  );
}
