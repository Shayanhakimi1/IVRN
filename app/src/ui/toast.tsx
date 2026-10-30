"use client";

import { useEffect, useSyncExternalStore } from "react";
import { AlertIcon, CheckCircleIcon, CloseIcon, InfoIcon } from "./icons";

// Toasts: the result of an action (saved, approved, declined, failed) appears briefly in one
// corner instead of a colored box inside the form. Field errors never go here; they stay under
// their field. Success is announced politely; errors as alerts. Motion respects reduced motion.

export type ToastTone = "success" | "error" | "info";
type ToastItem = { id: number; tone: ToastTone; title: string; description?: string };

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const EMPTY: ToastItem[] = [];

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

export function toast(tone: ToastTone, title: string, description?: string) {
  if (!title) return;
  // The same message twice in a row (e.g. a double submit) shows once.
  const last = items[items.length - 1];
  if (last && last.tone === tone && last.title === title && last.description === description) return;
  const id = nextId++;
  items = [...items.slice(-3), { id, tone, title, description }];
  emit();
  setTimeout(() => dismissToast(id), tone === "error" ? 7000 : 4000);
}

const STYLE = {
  success: { box: "border-success/25 bg-white", bar: "bg-success", icon: CheckCircleIcon, iconCls: "text-success" },
  error: { box: "border-danger/25 bg-white", bar: "bg-danger", icon: AlertIcon, iconCls: "text-danger" },
  info: { box: "border-info/25 bg-white", bar: "bg-info", icon: InfoIcon, iconCls: "text-info" },
} as const;

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => items, () => EMPTY);
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:left-5 sm:w-96 print:hidden">
      {/* Two live regions, so errors interrupt and successes wait their turn. */}
      <div aria-live="polite" className="contents">
        {list.filter((t) => t.tone !== "error").map((t) => (
          <ToastCard key={t.id} t={t} />
        ))}
      </div>
      <div aria-live="assertive" className="contents">
        {list.filter((t) => t.tone === "error").map((t) => (
          <ToastCard key={t.id} t={t} />
        ))}
      </div>
    </div>
  );
}

function ToastCard({ t }: { t: ToastItem }) {
  const s = STYLE[t.tone];
  const Icon = s.icon;
  return (
    <div role={t.tone === "error" ? "alert" : "status"} className={`toast-in pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-2xl border px-4 py-3 shadow-lift ${s.box}`}>
      <span aria-hidden className={`absolute inset-y-0 right-0 w-1 ${s.bar}`} />
      <Icon className={`mt-0.5 size-5 shrink-0 ${s.iconCls}`} />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold leading-6 text-ink">{t.title}</p>
        {t.description ? <p className="mt-0.5 leading-6 text-ink-soft">{t.description}</p> : null}
      </div>
      <button type="button" onClick={() => dismissToast(t.id)} aria-label="بستن پیام" className="-me-1 grid size-7 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-surface hover:text-ink">
        <CloseIcon className="size-4" />
      </button>
    </div>
  );
}

/** For pages reached after a redirect («ارجاع فرستاده شد»): shows one toast when it mounts. */
export function ToastOnMount({ tone, title, description }: { tone: ToastTone; title: string; description?: string }) {
  useEffect(() => {
    toast(tone, title, description);
  }, [tone, title, description]);
  return null;
}
