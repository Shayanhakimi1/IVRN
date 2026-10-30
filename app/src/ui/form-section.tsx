import type { ReactNode } from "react";

/** A titled group of form fields on its own surface. */
export function FormSection({
  title,
  description,
  children,
  columns = 2,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  columns?: 2 | 3;
}) {
  return (
    <fieldset className="rounded-[20px] bg-surface-raised p-5 shadow-soft sm:p-7">
      <legend className="sr-only">{title}</legend>
      <div className="mb-5">
        <h2 aria-hidden className="text-base font-bold text-ink">
          {title}
        </h2>
        {description ? <p className="mt-0.5 text-sm text-ink-muted">{description}</p> : null}
      </div>
      <div className={`grid gap-x-5 gap-y-5 ${columns === 3 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2"}`}>{children}</div>
    </fieldset>
  );
}

/** Spans the full row of a FormSection grid. */
export const Full = "sm:col-span-full";
