import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listAllGuides, listCenterUploadAccess } from "@/modules/exercises/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { SectionBanner } from "@/ui/banners";
import { Badge, EmptyState, Loading, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { MediaView } from "@/ui/exercises/library";
import { ImageIcon, SearchIcon } from "@/ui/icons";
import { label } from "@/ui/labels";
import { PlatformDeleteGuide, PlatformRemoveMedia, PlatformShareToggle, UploadAccessToggle } from "./forms";

export const metadata: Metadata = { title: "فیلم‌های آموزشی مراکز" };

export default function AdminExercisesPage({ searchParams }: PageProps<"/admin/exercises">) {
  return (
    <Suspense fallback={<Loading />}>
      <AdminExercises searchParams={searchParams} />
    </Suspense>
  );
}

const TABS = [
  { value: "media", text: "فیلم‌ها و تمرین‌ها" },
  { value: "centers", text: "مراکز مجاز به بارگذاری" },
] as const;

async function AdminExercises({ searchParams }: { searchParams: PageProps<"/admin/exercises">["searchParams"] }) {
  const ctx = await requirePagePermission("platform.exercise.manage");
  const sp = await searchParams;
  const view = sp.view === "centers" ? "centers" : "media";

  return (
    <div className="space-y-6">
      <SectionBanner
        title="فیلم‌های آموزشی مراکز"
        description="فیلم‌ها و عکس‌های تمرین در منزل که مراکز بارگذاری کرده‌اند. هر فایل را می‌توانید ببینید و حذف کنید و تعیین کنید کدام مراکز اجازه‌ی بارگذاری دارند."
        icon={<ImageIcon className="size-6" />}
      />
      <nav aria-label="بخش‌ها" className="flex gap-1 overflow-x-auto rounded-2xl bg-surface-raised p-1 shadow-soft sm:inline-flex">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={`?view=${t.value}`}
            aria-current={t.value === view ? "page" : undefined}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition-colors duration-150 ${
              t.value === view ? "bg-brand-600 text-white" : "text-ink-muted hover:bg-surface-sunk hover:text-ink"
            }`}
          >
            {t.text}
          </Link>
        ))}
      </nav>
      {view === "centers" ? (
        <Centers ctx={ctx} />
      ) : (
        <Media ctx={ctx} q={typeof sp.q === "string" ? sp.q : undefined} page={typeof sp.page === "string" ? sp.page : undefined} />
      )}
    </div>
  );
}

type Ctx = Awaited<ReturnType<typeof requirePagePermission>>;

async function Media({ ctx, q, page }: { ctx: Ctx; q?: string; page?: string }) {
  const result = await listAllGuides(ctx, { q, page });
  const pageHref = (n: number) => `?${new URLSearchParams({ view: "media", ...(result.q ? { q: result.q } : {}), ...(n > 1 ? { page: String(n) } : {}) })}`;
  return (
    <>
      <form role="search" className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="view" value="media" />
        <label className="relative min-w-64 flex-1 sm:max-w-md">
          <span className="sr-only">جست‌وجو</span>
          <SearchIcon className="pointer-events-none absolute inset-s-3 top-1/2 size-4.5 -translate-y-1/2 text-ink-faint" />
          <input
            name="q"
            defaultValue={result.q}
            placeholder="نام تمرین، مرکز یا بارگذارکننده"
            className="w-full rounded-[10px] border border-line-control bg-white py-2.5 ps-10 pe-3 text-[15px] outline-none focus:border-brand-600 focus:ring-4 focus:ring-brand-600/12"
          />
        </label>
        <button className="btn btn-secondary">جست‌وجو</button>
        <span className="num text-sm text-ink-muted">{toFaDigits(result.total)} تمرین</span>
      </form>
      {result.items.length === 0 ? (
        <EmptyState title={result.q ? "تمرینی با این مشخصات پیدا نشد" : "هنوز مرکزی تمرینی ثبت نکرده است"} />
      ) : (
        <div className="space-y-4">
          {result.items.map((g) => (
            <article key={g.id} className="rounded-[20px] bg-surface-raised p-5 shadow-soft sm:p-6">
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-ink">
                    {g.title}
                    {g.shared ? <Badge tone="green">نمایش به مراکز دیگر</Badge> : null}
                    {g.status === "archived" ? <Badge>بایگانی</Badge> : null}
                    {g.copies ? <Badge tone="blue">{toFaDigits(g.copies)} مرکز اضافه کرده</Badge> : null}
                  </h2>
                  <p className="text-sm text-ink-muted">
                    {g.centerName}
                    {g.authorName ? ` · ${g.authorName}` : ""} · {formatDateTimeFa(g.updatedAt)}
                  </p>
                </div>
                <PlatformShareToggle guideId={g.id} shared={g.shared} />
              </header>
              {g.description ? <p className="mt-3 max-w-3xl whitespace-pre-line text-[15px] leading-8 text-ink-soft">{g.description}</p> : null}
              {g.media.length ? (
                <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {g.media.map((m) => (
                    <li key={m.id} className="space-y-2">
                      <MediaView m={m} />
                      <PlatformRemoveMedia fileId={m.fileId} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-ink-muted">فیلم یا عکسی ندارد.</p>
              )}
              <div className="mt-5 border-t border-line-soft pt-4">
                <PlatformDeleteGuide guideId={g.id} />
              </div>
            </article>
          ))}
        </div>
      )}
      {result.pages > 1 ? (
        <nav aria-label="صفحه‌های فهرست" className="flex flex-wrap items-center justify-center gap-2">
          {result.page > 1 ? (
            <Link href={pageHref(result.page - 1)} className="btn btn-secondary">
              صفحه‌ی قبل
            </Link>
          ) : null}
          <span className="num text-sm text-ink-muted">
            صفحه‌ی {toFaDigits(result.page)} از {toFaDigits(result.pages)}
          </span>
          {result.page < result.pages ? (
            <Link href={pageHref(result.page + 1)} className="btn btn-secondary">
              صفحه‌ی بعد
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

async function Centers({ ctx }: { ctx: Ctx }) {
  const centers = await listCenterUploadAccess(ctx);
  if (centers.length === 0) return <EmptyState title="مرکز فیزیوتراپی‌ای ثبت نشده است" />;
  return (
    <div className="space-y-3">
      <p className="text-sm leading-7 text-ink-muted">
        مرکزی که بارگذاری‌اش بسته باشد، فیلم‌های قبلی‌اش را نگه می‌دارد و می‌تواند تمرین‌های مراکز دیگر را اضافه کند، ولی فایل تازه بارگذاری نمی‌کند.
      </p>
      <Table head={["مرکز", "وضعیت مرکز", "فیلم‌ها", "بارگذاری", ""]}>
        {centers.map((c) => (
          <Tr key={c.id}>
            <Td className="font-medium">
              {c.name}
              {c.city ? <span className="text-ink-muted"> · {c.city}</span> : null}
            </Td>
            <Td>{label("approval", c.approvalStatus)}</Td>
            <Td className="num">{toFaDigits(c.videos)}</Td>
            <Td>
              <StatusBadge tone={c.allowed ? "green" : "red"}>{c.allowed ? "مجاز" : "بسته"}</StatusBadge>
            </Td>
            <Td>
              <UploadAccessToggle organizationId={c.id} allowed={c.allowed} />
            </Td>
          </Tr>
        ))}
      </Table>
    </div>
  );
}
