import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { compareAssessments } from "@/modules/assessments/compare";
import { getEpisode } from "@/modules/episodes/service";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { isAppError } from "@/shared/errors/app-error";
import { requirePagePermission } from "@/shared/http/guard";
import { Badge, EmptyState, Loading, PageHeader } from "@/ui/components";
import { AnswerText } from "@/ui/assessment/assessment-view";
import { label } from "@/ui/labels";
import { Signed } from "@/ui/signed";

export const metadata: Metadata = { title: "مقایسه‌ی ارزیابی‌ها" };

export default function ComparePage({ params, searchParams }: PageProps<"/episodes/[id]/compare">) {
  return (
    <Suspense fallback={<Loading />}>
      <Compare params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const CHANGE = {
  changed: { tone: "blue", text: "تغییر کرد" },
  added: { tone: "green", text: "تازه ثبت شد" },
  removed: { tone: "amber", text: "در ارزیابی بعدی نیست" },
  same: { tone: "neutral", text: "بدون تغییر" },
} as const;


/**
 * «مقایسه‌ی ارزیابی‌ها»: every finding of the form, the earlier assessment next to the later one,
 * with what changed — the form-level view of the patient's progress (measures have their own charts).
 */
async function Compare({ params, searchParams }: { params: PageProps<"/episodes/[id]/compare">["params"]; searchParams: PageProps<"/episodes/[id]/compare">["searchParams"] }) {
  const ctx = await requirePagePermission("episode.read");
  const { id } = await params;
  const sp = await searchParams;
  const { episode: e, patient } = await getEpisode(ctx, id).catch((err) => {
    if (isAppError(err) && (err.code === "NOT_FOUND" || err.code === "VALIDATION_ERROR")) notFound();
    throw err;
  });
  const data = await compareAssessments(ctx, e.id, { from: typeof sp.from === "string" ? sp.from : undefined, to: typeof sp.to === "string" ? sp.to : undefined });
  const onlyChanged = sp.all !== "1";
  const rows = onlyChanged ? data.rows.filter((r) => r.change !== "same") : data.rows;
  const option = (a: (typeof data.list)[number]) => `${label("assessmentKind", a.kind)} · ${formatDateTimeFa(a.assessedAt)} · ${a.templateName}`;
  const sections = [...new Set(rows.map((r) => r.sectionLabel))];

  return (
    <div className="space-y-5">
      <PageHeader
        title="مقایسه‌ی ارزیابی‌ها"
        description={`${patient.name} · ${label("track", e.primaryTrack)}. هر یافته‌ی فرم، ارزیابی قبلی در کنار ارزیابی بعدی.`}
        crumbs={[
          { href: "/episodes", text: "دوره‌های درمان" },
          { href: `/episodes/${e.id}`, text: patient.name },
        ]}
      />
      {!data.from || !data.to ? (
        <EmptyState title="برای مقایسه دست‌کم دو ارزیابی نهایی‌شده لازم است">
          پس از نهایی شدن ارزیابی بعدی، تغییر هر یافته اینجا نمایش داده می‌شود.
        </EmptyState>
      ) : (
        <>
          <form className="flex flex-wrap items-end gap-3 rounded-2xl bg-surface-raised p-4 shadow-soft">
            <label className="min-w-64 flex-1 text-sm">
              <span className="mb-1 block text-ink-soft">ارزیابی قبلی</span>
              <select name="from" defaultValue={data.from.id} className="w-full cursor-pointer rounded-[10px] border border-line-control bg-white px-3 py-2.5 text-[15px]">
                {data.list.map((a) => (
                  <option key={a.id} value={a.id}>
                    {option(a)}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-64 flex-1 text-sm">
              <span className="mb-1 block text-ink-soft">ارزیابی بعدی</span>
              <select name="to" defaultValue={data.to.id} className="w-full cursor-pointer rounded-[10px] border border-line-control bg-white px-3 py-2.5 text-[15px]">
                {data.list.map((a) => (
                  <option key={a.id} value={a.id}>
                    {option(a)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm text-ink-soft">
              <input type="checkbox" name="all" value="1" defaultChecked={!onlyChanged} className="size-4 accent-brand-600" />
              نمایش یافته‌های بدون تغییر
            </label>
            <button className="btn btn-secondary">مقایسه</button>
          </form>

          <p className="num text-sm text-ink-soft">
            {toFaDigits(data.changed)} یافته از {toFaDigits(data.rows.length)} یافته‌ی ثبت‌شده تغییر کرده است
            {data.from.nameFa !== data.to.nameFa ? ` · فرم‌ها متفاوت‌اند («${data.from.nameFa}» و «${data.to.nameFa}»)؛ فقط فیلدهای هم‌نام مقایسه شده‌اند` : ""}.
          </p>

          {rows.length === 0 ? (
            <EmptyState title="یافته‌ای تغییر نکرده است">برای دیدن همه‌ی یافته‌ها «نمایش یافته‌های بدون تغییر» را بزنید.</EmptyState>
          ) : (
            sections.map((s) => (
              <section key={s} className="rounded-[15px] border border-line-soft bg-surface-raised p-5 shadow-soft sm:p-6">
                <h2 className="mb-3 text-[15px] font-extrabold text-ink">{s}</h2>
                <div className="-mx-5 overflow-x-auto sm:-mx-6">
                  <table className="w-full min-w-160 text-right text-sm">
                    <thead className="text-xs text-ink-muted">
                      <tr className="border-y border-line-soft">
                        <th scope="col" className="px-5 py-2 font-bold sm:px-6">یافته</th>
                        <th scope="col" className="px-3 py-2 font-bold">
                          {label("assessmentKind", data.from.kind)} <span className="num font-normal">({formatDateTimeFa(data.from.assessedAt).split(" ")[0]})</span>
                        </th>
                        <th scope="col" className="px-3 py-2 font-bold">
                          {label("assessmentKind", data.to.kind)} <span className="num font-normal">({formatDateTimeFa(data.to.assessedAt).split(" ")[0]})</span>
                        </th>
                        <th scope="col" className="px-5 py-2 font-bold sm:px-6">تغییر</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {rows
                        .filter((r) => r.sectionLabel === s)
                        .map((r) => {
                          const c = CHANGE[r.change];
                          return (
                            <tr key={`${r.key}|${r.instance}`} className="align-top">
                              <th scope="row" className="px-5 py-2.5 font-semibold text-ink sm:px-6">
                                {r.field.labelFa}
                                {r.instance ? <span className="block text-xs font-normal text-ink-muted">{label(r.field.repeatPer === "limb" ? "limb" : "gait", r.instance)}</span> : null}
                              </th>
                              <td className="px-3 py-2.5 text-ink-soft">{r.fromField ? <AnswerText f={r.fromField} a={r.from} /> : <span className="text-ink-faint">در این فرم نبود</span>}</td>
                              <td className="px-3 py-2.5 text-ink">
                                <AnswerText f={r.field} a={r.to} />
                              </td>
                              <td className="px-5 py-2.5 sm:px-6">
                                {r.delta !== null && r.delta !== 0 ? <Signed value={r.delta} className="num me-2 font-bold text-ink" /> : null}
                                <Badge tone={c.tone}>{c.text}</Badge>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))
          )}
          <p className="text-xs leading-6 text-ink-muted">
            «تغییر کرد» فقط می‌گوید مقدار ثبت‌شده عوض شده است؛ بهتر یا بدتر بودنِ هر یافته را درمانگر تفسیر می‌کند. روند عددی معیارها در{" "}
            <Link href={`/episodes/${e.id}#progress`} className="font-semibold text-brand-700 hover:underline">
              روند بهبود
            </Link>{" "}
            آمده است.
          </p>
        </>
      )}
    </div>
  );
}
