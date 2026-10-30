"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { MenuIcon } from "@/ui/icons";

const DrawerContext = createContext<{ open: boolean; setOpen: (v: boolean) => void }>({ open: false, setOpen: () => {} });

/**
 * App shell frame: fixed sidebar on the right (desktop) that becomes a drawer below lg.
 * Sidebar and topbar are server components passed in as slots.
 */
export function ShellFrame({ sidebar, topbar, children }: { sidebar: ReactNode; topbar: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Popover menus built on <details> close on an outside click or Escape, like a menu should.
  useEffect(() => {
    const closeOthers = (target: EventTarget | null) => {
      document.querySelectorAll<HTMLDetailsElement>("details[data-popover][open]").forEach((d) => {
        if (!(target instanceof Node) || !d.contains(target)) d.open = false;
      });
    };
    const onClick = (e: MouseEvent) => closeOthers(e.target);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeOthers(null);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <DrawerContext value={{ open, setOpen }}>
      <div className="min-h-dvh">
        <aside
          id="app-sidebar"
          aria-label="منوی اصلی"
          data-open={open}
          // Following a link (or submitting the organization switch) closes the drawer.
          // Reading the pathname here would make the whole shell dynamic.
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a, button[type=submit], form button")) setOpen(false);
          }}
          className="shell-sidebar fixed inset-y-0 right-0 z-40 flex w-[252px] flex-col overflow-y-auto text-navy-200 print:hidden max-lg:invisible max-lg:translate-x-full data-[open=true]:max-lg:visible data-[open=true]:max-lg:translate-x-0 data-[open=true]:max-lg:shadow-2xl"
        >
          {sidebar}
        </aside>
        {open ? (
          <button type="button" aria-label="بستن منو" className="drawer-scrim fixed inset-0 z-30 bg-navy-950/40 lg:hidden" onClick={() => setOpen(false)} />
        ) : null}
        <div className="min-w-0 lg:mr-[252px] print:mr-0!">
          {topbar}
          <main id="main" className="mx-auto max-w-[1560px] px-4 py-6 sm:px-7 sm:py-7 print:max-w-none print:p-0!">
            {children}
          </main>
        </div>
      </div>
    </DrawerContext>
  );
}

export function MenuButton() {
  const { open, setOpen } = useContext(DrawerContext);
  return (
    <button
      type="button"
      className="icon-btn lg:hidden"
      aria-label="منو"
      aria-controls="app-sidebar"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
    >
      <MenuIcon className="size-5" />
    </button>
  );
}
