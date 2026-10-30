"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SettingsTabs({ tabs }: { tabs: { href: string; text: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="تنظیمات" className="mb-6 flex gap-1 overflow-x-auto rounded-2xl bg-surface-raised p-1 shadow-soft sm:inline-flex">
      {tabs.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition-colors duration-150 ${
              active ? "bg-brand-600 text-white" : "text-ink-muted hover:bg-surface-sunk hover:text-ink"
            }`}
          >
            {t.text}
          </Link>
        );
      })}
    </nav>
  );
}
