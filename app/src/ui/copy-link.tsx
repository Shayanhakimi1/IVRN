"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { CopyIcon } from "./icons";

const noop = () => () => {};

/** A link the user hands to someone else: read-only field, copy button, optional open and share. */
export function CopyLink({ url, title, children, open = false }: { url: string; title: string; children?: ReactNode; open?: boolean }) {
  const [copied, setCopied] = useState(false);
  // Server render: no share button; the client adds it where the browser supports it.
  const canShare = useSyncExternalStore(noop, () => typeof navigator.share === "function", () => false);
  return (
    <div role="status" className="reveal mt-3 rounded-2xl bg-brand-50 p-4 text-sm">
      <p className="font-semibold text-brand-900">{title}</p>
      {children ? <div className="mt-0.5 text-ink-soft">{children}</div> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={url}
          aria-label="لینک"
          onFocus={(e) => e.currentTarget.select()}
          className="ltr min-w-0 flex-1 basis-60 rounded-[10px] border border-line-control bg-white px-3 py-2 text-xs"
        />
        <button
          type="button"
          className="btn btn-secondary min-h-9 gap-1.5 text-sm"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          }}
        >
          <CopyIcon className="size-4" />
          {copied ? "کپی شد" : "کپی لینک"}
        </button>
        {canShare ? (
          <button type="button" className="btn btn-secondary min-h-9 text-sm" onClick={() => navigator.share({ url }).catch(() => undefined)}>
            اشتراک‌گذاری
          </button>
        ) : null}
        {open ? (
          <a href={url} target="_blank" rel="noreferrer" className="px-2 text-sm font-semibold text-brand-700 hover:underline">
            مشاهده
          </a>
        ) : null}
      </div>
    </div>
  );
}
