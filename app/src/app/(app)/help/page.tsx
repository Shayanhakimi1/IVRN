import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/shared/http/guard";
import { toFaDigits } from "@/shared/dates/jalali";
import { NoticeBanner, SectionBanner } from "@/ui/banners";
import { Loading } from "@/ui/components";
import { CheckCircleIcon, CloseIcon, InfoIcon } from "@/ui/icons";
import { COMMON, guideFor, type Guide, type GuideRole, type Task } from "@/ui/help/content";

export const metadata: Metadata = { title: "راهنما" };

export default function HelpPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Help />
    </Suspense>
  );
}

/**
 * «راهنما»: the viewer's own role guide only (owner's request) — never another role's — plus the
 * part that applies to everyone. A user not yet in a center sees only the common part.
 */
async function Help() {
  const ctx = await requireUser();
  const own: GuideRole | null = ctx.roleCode ?? (ctx.isPlatformAdmin ? "platform_admin" : null);
  const guide = own ? guideFor(own) : undefined;
  const toc = [
    ...(guide ? guide.tasks.map((t) => ({ id: t.id, title: t.title })) : []),
    ...(guide?.faq.length ? [{ id: "faq", title: "پرسش‌های رایج" }] : []),
    { id: "common", title: "برای همه" },
  ];

  return (
    <div className="space-y-6">
      <SectionBanner
        title={guide ? `راهنمای ${guide.name}` : "راهنما"}
        description="کارهای شما قدم‌به‌قدم، با همان نام‌هایی که روی دکمه‌ها و منوها می‌بینید."
        icon={<InfoIcon className="size-6" />}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="min-w-0 space-y-6">
          {!guide ? (
            <NoticeBanner title="هنوز نقشی در مرکزی ندارید">پس از تأیید عضویت توسط مدیر مرکز، راهنمای نقش شما اینجا نمایش داده می‌شود.</NoticeBanner>
          ) : (
            <GuideBody guide={guide} />
          )}

          <section id="common" aria-labelledby="common-title" className="scroll-mt-24">
            <h2 id="common-title" className="mb-3 text-[15px] font-extrabold text-ink">
              برای همه
            </h2>
            <div className="divide-y divide-line-soft rounded-[15px] border border-line-soft bg-surface-raised shadow-soft">
              {COMMON.map((t) => (
                <TaskBlock key={t.id} task={t} />
              ))}
            </div>
          </section>
        </div>

        <aside className="sticky top-24 hidden lg:block" aria-label="فهرست راهنما">
          <p className="mb-2 text-xs font-bold text-ink-muted">در این راهنما</p>
          <ul className="space-y-0.5 border-s border-line-soft">
            {toc.map((x) => (
              <li key={x.id}>
                <a href={`#${x.id}`} className="-ms-px block border-s-2 border-transparent py-1.5 ps-3 text-sm text-ink-muted hover:border-brand-600 hover:text-ink">
                  {x.title}
                </a>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}

function GuideBody({ guide }: { guide: Guide }) {
  return (
    <>
          <section aria-labelledby="role-title" className="rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6">
            <h2 id="role-title" className="text-lg font-extrabold text-ink">
              کار شما در سامانه
            </h2>
            <p className="mt-1.5 max-w-3xl text-[15px] leading-8 text-ink-soft">{guide.summary}</p>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <h3 className="mb-2 text-sm font-bold text-ink">می‌توانید</h3>
                <ul className="space-y-1.5 text-sm text-ink-soft">
                  {guide.can.map((x) => (
                    <li key={x} className="flex gap-2">
                      <CheckCircleIcon className="mt-1 size-4 shrink-0 text-success" />
                      {x}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-bold text-ink">در این نقش نیست</h3>
                <ul className="space-y-1.5 text-sm text-ink-soft">
                  {guide.cannot.map((x) => (
                    <li key={x} className="flex gap-2">
                      <CloseIcon className="mt-1 size-4 shrink-0 text-ink-faint" />
                      {x}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section aria-label="کارها" className="divide-y divide-line-soft rounded-[15px] border border-line-soft bg-surface-raised shadow-soft">
            {guide.tasks.map((t) => (
              <TaskBlock key={t.id} task={t} />
            ))}
          </section>

          {guide.faq.length ? (
            <section id="faq" aria-labelledby="faq-title" className="scroll-mt-24 rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6">
              <h2 id="faq-title" className="mb-3 text-[15px] font-extrabold text-ink">
                پرسش‌های رایج
              </h2>
              <div className="divide-y divide-line-soft">
                {guide.faq.map((f) => (
                  <details key={f.q} className="group py-3">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-ink [&::-webkit-details-marker]:hidden">
                      {f.q}
                      <span aria-hidden className="text-ink-faint transition-transform duration-150 group-open:rotate-45">
                        +
                      </span>
                    </summary>
                    <p className="mt-2 max-w-3xl text-sm leading-7 text-ink-soft">{f.a}</p>
                  </details>
                ))}
              </div>
            </section>
          ) : null}
    </>
  );
}

/** A task: a real sequence, so its steps are numbered on a line. */
function TaskBlock({ task }: { task: Task }) {
  return (
    <article id={task.id} className="scroll-mt-24 p-5 sm:p-6">
      <h2 className="text-[15px] font-extrabold text-ink">{task.title}</h2>
      {task.why ? <p className="mt-1 max-w-3xl text-sm text-ink-muted">{task.why}</p> : null}
      <ol className="mt-4 space-y-0">
        {task.steps.map((st, i) => (
          <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
            {i < task.steps.length - 1 ? <span aria-hidden className="absolute inset-y-0 start-[13px] top-7 w-px bg-line-soft" /> : null}
            <span aria-hidden className="num relative grid size-7 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-extrabold text-brand-700 ring-1 ring-brand-200">
              {toFaDigits(i + 1)}
            </span>
            <p className="max-w-3xl pt-0.5 text-[15px] leading-7 text-ink">
              {st.text}
              {st.href ? (
                <>
                  {" "}
                  <Link href={st.href} className="whitespace-nowrap text-sm font-semibold text-brand-700 hover:underline">
                    باز کردن صفحه
                  </Link>
                </>
              ) : null}
            </p>
          </li>
        ))}
      </ol>
      {task.tip ? (
        <p className="mt-4 flex max-w-3xl gap-2 rounded-xl bg-info-50 px-3.5 py-2.5 text-sm leading-7 text-ink-soft">
          <InfoIcon className="mt-1 size-4 shrink-0 text-info" />
          {task.tip}
        </p>
      ) : null}
    </article>
  );
}
