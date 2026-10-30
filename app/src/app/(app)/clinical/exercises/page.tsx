import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { listGuides } from "@/modules/exercises/service";
import { EXERCISE_MEDIA_MAX_MB } from "@/modules/files/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { requireUser } from "@/shared/http/guard";
import { SectionBanner } from "@/ui/banners";
import { Badge, Card, EmptyState, Loading } from "@/ui/components";
import { CreateGuideForm, EditGuideForm, GuideStatusButton, MediaView, RemoveMediaButton, UploadMediaForm } from "@/ui/exercises/library";
import { ImageIcon } from "@/ui/icons";

export const metadata: Metadata = { title: "فیلم‌های آموزشی" };

export default function ExerciseLibraryPage({ searchParams }: PageProps<"/clinical/exercises">) {
  return (
    <Suspense fallback={<Loading />}>
      <Library searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * «فیلم‌های آموزشی»: the center admin or a therapist records each home exercise once — name, how
 * to do it, videos and photos — and picks it when prescribing; the owner sees it on the link.
 */
async function Library({ searchParams }: { searchParams: PageProps<"/clinical/exercises">["searchParams"] }) {
  const ctx = await requireUser();
  if (!can(ctx, "exercise_library.manage") && !can(ctx, "home_exercise.manage")) redirect("/dashboard");
  const sp = await searchParams;
  const archived = sp.archived === "1";
  const manage = can(ctx, "exercise_library.manage");
  const guides = (await listGuides(ctx, { includeArchived: archived })).filter((g) => (archived ? g.status === "archived" : true));

  return (
    <div className="space-y-6">
      <SectionBanner
        title="فیلم‌های آموزشی"
        description="هر تمرین در منزل یک بار با توضیح، فیلم و عکس ثبت می‌شود. هنگام تجویز انتخابش کنید تا صاحب حیوان روی لینک برنامه‌ی تمرین ببیند."
        icon={<ImageIcon className="size-6" />}
      />

      <nav aria-label="فهرست" className="flex gap-1 rounded-xl bg-surface-raised p-1 shadow-soft sm:inline-flex">
        {[
          { href: "/clinical/exercises", text: "تمرین‌های فعال", current: !archived },
          { href: "/clinical/exercises?archived=1", text: "بایگانی", current: archived },
        ].map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.current ? "page" : undefined}
            className="rounded-lg px-4 py-2 text-sm text-ink-muted hover:text-ink aria-[current=page]:bg-brand-50 aria-[current=page]:font-bold aria-[current=page]:text-brand-700"
          >
            {t.text}
          </Link>
        ))}
      </nav>

      {manage && !archived ? (
        <Card title="تمرین تازه" description="اول نام و روش اجرا را ثبت کنید؛ بعد فیلم یا عکس آن را بارگذاری کنید.">
          <CreateGuideForm />
        </Card>
      ) : null}

      {guides.length === 0 ? (
        <EmptyState title={archived ? "تمرین بایگانی‌شده‌ای نیست" : "هنوز تمرینی ثبت نشده است"}>
          {archived ? null : manage ? "اولین تمرین را با فرم بالا اضافه کنید." : "مدیر مرکز یا درمانگر، تمرین‌ها و فیلم‌هایشان را اینجا ثبت می‌کند."}
        </EmptyState>
      ) : (
        <div className="space-y-5">
          {guides.map((g) => (
            <article key={g.id} id={`guide-${g.id}`} aria-labelledby={`guide-title-${g.id}`} className="scroll-mt-24 rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6">
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 id={`guide-title-${g.id}`} className="text-[17px] font-extrabold text-ink">
                    {g.title}
                  </h2>
                  <p className="num mt-0.5 text-xs text-ink-muted">
                    {toFaDigits(g.media.filter((m) => m.kind === "video").length)} فیلم · {toFaDigits(g.media.filter((m) => m.kind === "image").length)} عکس · به‌روزرسانی {formatDateTimeFa(g.updatedAt)}
                    {g.authorName ? ` · ${g.authorName}` : ""}
                  </p>
                </div>
                <span className="flex items-center gap-2">
                  {g.status === "archived" ? <Badge>بایگانی</Badge> : null}
                  {manage ? <GuideStatusButton guideId={g.id} archived={g.status === "archived"} /> : null}
                </span>
              </header>
              {g.description ? <p className="mt-3 max-w-3xl whitespace-pre-line text-[15px] leading-8 text-ink-soft">{g.description}</p> : null}
              {g.media.length ? (
                <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {g.media.map((m) => (
                    <li key={m.id} className="space-y-2">
                      <MediaView m={m} />
                      {manage ? <RemoveMediaButton mediaId={m.id} /> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-ink-muted">هنوز فیلم یا عکسی بارگذاری نشده است.</p>
              )}
              {manage && g.status === "active" ? (
                <div className="mt-5 grid gap-5 border-t border-line-soft pt-5 lg:grid-cols-2">
                  <section aria-label="بارگذاری فیلم یا عکس">
                    <h3 className="mb-3 text-sm font-bold text-ink">افزودن فیلم یا عکس</h3>
                    <UploadMediaForm guideId={g.id} maxMb={EXERCISE_MEDIA_MAX_MB} />
                  </section>
                  <details className="rounded-2xl bg-surface p-1 ring-1 ring-line-soft lg:self-start">
                    <summary className="cursor-pointer rounded-xl px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-surface-sunk">ویرایش نام و توضیحات</summary>
                    <div className="px-3 pb-3 pt-2">
                      <EditGuideForm id={g.id} title={g.title} description={g.description} />
                    </div>
                  </details>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
