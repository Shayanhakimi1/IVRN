import { NEXT_RELEASE_TEXT } from "@/shared/config/features";
import { ClockIcon } from "./icons";

/** A held-back section, in place on a page or as the whole page («به‌روزرسانی بعدی»). */
export function NextReleaseNotice({ title = "ارزیابی، اهداف و روند بهبود", compact = false }: { title?: string; compact?: boolean }) {
  return (
    <section
      className={`flex items-start gap-4 rounded-[15px] border border-dashed border-line bg-surface-raised ${compact ? "p-5" : "p-7 sm:p-9"}`}
      aria-label={title}
    >
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-[#eaf3fa] text-[#285d82]">
        <ClockIcon className="size-5" />
      </span>
      <div>
        <h2 className={`font-extrabold text-ink ${compact ? "text-[15px]" : "text-lg"}`}>{title}</h2>
        <p className="mt-1 text-sm leading-7 text-ink-muted">
          {NEXT_RELEASE_TEXT} اطلاعاتی که تا امروز ثبت شده محفوظ است و در نسخه‌ی بعدی دوباره دیده می‌شود.
        </p>
      </div>
    </section>
  );
}

/** A whole held-back section: replaces its pages through the section's layout. */
export function NextReleasePage() {
  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">سامانه مدیریت توان‌بخشی</p>
        <h1 className="mt-1 text-2xl font-extrabold text-ink">به‌زودی در پت فیزیو</h1>
        <p className="mt-1 text-sm text-ink-muted">این بخش برای نسخه‌ی بعدی سامانه آماده می‌شود.</p>
      </div>
      <NextReleaseNotice />
    </div>
  );
}
