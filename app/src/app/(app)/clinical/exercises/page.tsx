import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { canUploadMedia, listGuides, listSharedGuides } from "@/modules/exercises/service";
import { EXERCISE_MEDIA_MAX_MB } from "@/modules/files/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { requireUser } from "@/shared/http/guard";
import { NoticeBanner, SectionBanner } from "@/ui/banners";
import { Badge, Card, EmptyState, Loading } from "@/ui/components";
import {
  AdoptGuideButton,
  CreateGuideForm,
  DeleteGuideForm,
  EditGuideForm,
  GuideStatusButton,
  MediaView,
  RemoveMediaButton,
  ShareGuideButton,
  UploadMediaForm,
} from "@/ui/exercises/library";
import { ImageIcon } from "@/ui/icons";

export const metadata: Metadata = { title: "فیلم‌های آموزشی" };

export default function ExerciseLibraryPage({ searchParams }: PageProps<"/clinical/exercises">) {
  return (
    <Suspense fallback={<Loading />}>
      <Library searchParams={searchParams} />
    </Suspense>
  );
}

const TABS = [
  { tab: "active", href: "/clinical/exercises", text: "تمرین‌های فعال" },
  { tab: "archived", href: "/clinical/exercises?archived=1", text: "بایگانی" },
  { tab: "shared", href: "/clinical/exercises?tab=shared", text: "فیلم‌های مراکز دیگر" },
] as const;

/**
 * «فیلم‌های آموزشی»: the center admin or a therapist records each home exercise once — name, how
 * to do it, videos and photos — and picks it when prescribing; the owner sees it on the link.
 * The center admin may show a guide to other centers, which may add it to their own library.
 */
async function Library({ searchParams }: { searchParams: PageProps<"/clinical/exercises">["searchParams"] }) {
  const ctx = await requireUser();
  if (!can(ctx, "exercise_library.manage") && !can(ctx, "home_exercise.manage")) redirect("/dashboard");
  const sp = await searchParams;
  const tab = sp.tab === "shared" ? "shared" : sp.archived === "1" ? "archived" : "active";
  const manage = can(ctx, "exercise_library.manage");
  const isAdmin = ctx.roleCode === "org_admin";

  return (
    <div className="space-y-6">
      <SectionBanner
        title="فیلم‌های آموزشی"
        description="هر تمرین در منزل یک بار با توضیح، فیلم و عکس ثبت می‌شود. هنگام تجویز انتخابش کنید تا صاحب حیوان روی لینک برنامه‌ی تمرین ببیند."
        icon={<ImageIcon className="size-6" />}
      />

      <nav aria-label="فهرست" className="flex gap-1 overflow-x-auto rounded-xl bg-surface-raised p-1 shadow-soft sm:inline-flex">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.tab === tab ? "page" : undefined}
            className="whitespace-nowrap rounded-lg px-4 py-2 text-sm text-ink-muted hover:text-ink aria-[current=page]:bg-brand-50 aria-[current=page]:font-bold aria-[current=page]:text-brand-700"
          >
            {t.text}
          </Link>
        ))}
      </nav>

      {tab === "shared" ? (
        <SharedLibrary ctx={ctx} manage={manage} />
      ) : (
        <OwnLibrary ctx={ctx} archived={tab === "archived"} manage={manage} isAdmin={isAdmin} />
      )}
    </div>
  );
}

type Ctx = Awaited<ReturnType<typeof requireUser>>;

async function OwnLibrary({ ctx, archived, manage, isAdmin }: { ctx: Ctx; archived: boolean; manage: boolean; isAdmin: boolean }) {
  const [all, uploadAllowed] = await Promise.all([listGuides(ctx, { includeArchived: archived }), canUploadMedia(ctx)]);
  const guides = all.filter((g) => (archived ? g.status === "archived" : true));
  return (
    <>
      {manage && !archived && !uploadAllowed ? (
        <NoticeBanner tone="warning" title="بارگذاری فیلم و عکس برای این مرکز بسته است">
          مدیر سامانه بارگذاری فایل را برای این مرکز فعال نکرده است. می‌توانید تمرین را با توضیح ثبت کنید یا از «فیلم‌های مراکز دیگر» تمرین آماده اضافه کنید.
        </NoticeBanner>
      ) : null}

      {manage && !archived ? (
        <Card title="تمرین تازه" description="اول نام و روش اجرا را ثبت کنید؛ بعد فیلم یا عکس آن را بارگذاری کنید.">
          <CreateGuideForm />
        </Card>
      ) : null}

      {guides.length === 0 ? (
        <EmptyState title={archived ? "تمرین بایگانی‌شده‌ای نیست" : "هنوز تمرینی ثبت نشده است"}>
          {archived
            ? null
            : manage
              ? "اولین تمرین را با فرم بالا اضافه کنید، یا از «فیلم‌های مراکز دیگر» انتخاب کنید."
              : "مدیر مرکز یا درمانگر، تمرین‌ها و فیلم‌هایشان را اینجا ثبت می‌کند."}
        </EmptyState>
      ) : (
        <div className="space-y-5">
          {guides.map((g) => {
            const mayDelete = manage && (isAdmin || g.createdBy === ctx.userId);
            return (
              <article
                key={g.id}
                id={`guide-${g.id}`}
                aria-labelledby={`guide-title-${g.id}`}
                className="scroll-mt-24 rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6"
              >
                <header className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 id={`guide-title-${g.id}`} className="flex flex-wrap items-center gap-2 text-[17px] font-extrabold text-ink">
                      {g.title}
                      {g.shared ? <Badge tone="green">نمایش به مراکز دیگر</Badge> : null}
                      {g.sourceCenter ? <Badge tone="blue">از {g.sourceCenter}</Badge> : null}
                    </h2>
                    <p className="num mt-0.5 text-xs text-ink-muted">
                      {toFaDigits(g.media.filter((m) => m.kind === "video").length)} فیلم · {toFaDigits(g.media.filter((m) => m.kind === "image").length)} عکس ·
                      به‌روزرسانی {formatDateTimeFa(g.updatedAt)}
                      {g.authorName ? ` · ${g.authorName}` : ""}
                    </p>
                  </div>
                  <span className="flex flex-wrap items-center gap-2">
                    {g.status === "archived" ? <Badge>بایگانی</Badge> : null}
                    {isAdmin && manage && g.status === "active" && !g.sourceGuideId ? <ShareGuideButton guideId={g.id} shared={g.shared} /> : null}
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
                    {uploadAllowed ? (
                      <section aria-label="بارگذاری فیلم یا عکس">
                        <h3 className="mb-3 text-sm font-bold text-ink">افزودن فیلم یا عکس</h3>
                        <UploadMediaForm guideId={g.id} maxMb={EXERCISE_MEDIA_MAX_MB} />
                      </section>
                    ) : (
                      <p className="text-sm text-ink-muted">بارگذاری فیلم و عکس برای این مرکز بسته است.</p>
                    )}
                    <div className="space-y-3 lg:self-start">
                      <details className="rounded-2xl bg-surface p-1 ring-1 ring-line-soft">
                        <summary className="cursor-pointer rounded-xl px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-surface-sunk">
                          ویرایش نام و توضیحات
                        </summary>
                        <div className="px-3 pb-3 pt-2">
                          <EditGuideForm id={g.id} title={g.title} description={g.description} />
                        </div>
                      </details>
                      {mayDelete ? <DeleteGuideForm guideId={g.id} /> : null}
                    </div>
                  </div>
                ) : mayDelete ? (
                  <div className="mt-5 border-t border-line-soft pt-5">
                    <DeleteGuideForm guideId={g.id} />
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

/** Guides other centers chose to show; adding one copies it into this center's library. */
async function SharedLibrary({ ctx, manage }: { ctx: Ctx; manage: boolean }) {
  const guides = await listSharedGuides(ctx);
  if (guides.length === 0) {
    return (
      <EmptyState title="هنوز مرکزی فیلمی برای نمایش به دیگران انتخاب نکرده است">وقتی مدیر یک مرکز فیلمی را به اشتراک بگذارد، اینجا دیده می‌شود.</EmptyState>
    );
  }
  return (
    <div className="space-y-5">
      <p className="text-sm leading-7 text-ink-muted">
        این تمرین‌ها را مدیر مراکز دیگر برای نمایش انتخاب کرده‌اند. با «افزودن به فیلم‌های مرکز ما» تمرین با همان فیلم‌ها در فهرست شما قرار می‌گیرد و هنگام
        تجویز قابل انتخاب است.
      </p>
      {guides.map((g) => (
        <article key={g.id} className="rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[17px] font-extrabold text-ink">{g.title}</h2>
              <p className="num mt-0.5 text-xs text-ink-muted">
                {g.centerName} · {toFaDigits(g.media.filter((m) => m.kind === "video").length)} فیلم ·{" "}
                {toFaDigits(g.media.filter((m) => m.kind === "image").length)} عکس
              </p>
            </div>
            {g.adopted ? <Badge tone="green">در فیلم‌های مرکز شما هست</Badge> : manage ? <AdoptGuideButton guideId={g.id} /> : null}
          </header>
          {g.description ? <p className="mt-3 max-w-3xl whitespace-pre-line text-[15px] leading-8 text-ink-soft">{g.description}</p> : null}
          {g.media.length ? (
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {g.media.map((m) => (
                <li key={m.id}>
                  <MediaView m={m} />
                </li>
              ))}
            </ul>
          ) : null}
        </article>
      ))}
    </div>
  );
}
