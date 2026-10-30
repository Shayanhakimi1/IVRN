"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { AlertIcon } from "@/ui/icons";

/** Inside the app shell: the page failed; the navigation still works. No technical detail is shown. */
export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert" className="mx-auto mt-10 max-w-lg rounded-[20px] bg-surface-raised p-8 text-center shadow-soft">
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-warning-50 text-warning">
        <AlertIcon className="size-6" />
      </span>
      <h1 className="mt-4 text-lg font-extrabold text-ink">این صفحه باز نشد</h1>
      <p className="mt-1.5 text-sm leading-7 text-ink-muted">ممکن است دسترسی شما به این بخش محدود باشد یا ارتباط با سرور قطع شده باشد. دوباره تلاش کنید یا به داشبورد برگردید.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => retry()} className="btn btn-primary">
          تلاش دوباره
        </button>
        <Link href="/dashboard" className="btn btn-secondary">
          داشبورد
        </Link>
      </div>
    </div>
  );
}
