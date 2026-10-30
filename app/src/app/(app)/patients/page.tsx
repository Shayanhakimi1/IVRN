import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { searchPatients } from "@/modules/patients/service";
import { toFaDigits } from "@/shared/dates/jalali";
import { requirePagePermission } from "@/shared/http/guard";
import { NoticeBanner, SectionBanner } from "@/ui/banners";
import { ButtonLink, Card, EmptyState, Loading, PetAvatar, Table, Td, Tr } from "@/ui/components";
import { PawIcon, PlusIcon, SearchIcon } from "@/ui/icons";
import { label, options } from "@/ui/labels";

export const metadata: Metadata = { title: "پرونده بیماران" };

export default function PatientsPage({ searchParams }: PageProps<"/patients">) {
  return (
    <Suspense fallback={<Loading />}>
      <Patients searchParams={searchParams} />
    </Suspense>
  );
}

async function Patients({ searchParams }: { searchParams: PageProps<"/patients">["searchParams"] }) {
  const ctx = await requirePagePermission("patient.read");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const species = typeof sp.species === "string" ? sp.species : "";
  const cursor = typeof sp.cursor === "string" ? sp.cursor : undefined;
  const result = await searchPatients(ctx, { q: q || undefined, species: species || undefined, cursor });
  const filtered = Boolean(q || species);

  return (
    <div>
      <SectionBanner
        title="پرونده بیماران"
        description="فهرست پرونده‌های پایدار حیوان. برای یک مشکل جدید، دوره‌ی درمان جدا بسازید؛ پرونده‌ی تکراری نسازید."
        icon={<PawIcon className="size-6" />}
        actions={
          can(ctx, "patient.write") ? (
            <ButtonLink href="/patients/new" icon={<PlusIcon className="size-4" />}>
              ایجاد پرونده (پذیرش)
            </ButtonLink>
          ) : null
        }
      />
      {sp.deleted === "1" ? (
        <div className="mb-5">
          <NoticeBanner tone="success" title="پرونده حذف شد">
            پرونده با دوره‌ها و جلسه‌هایش از فهرست‌ها و گزارش‌ها حذف شد و حذف با نام شما در ممیزی ثبت شد.
          </NoticeBanner>
        </div>
      ) : null}
      <Card>
        <form className="mb-5 flex flex-wrap gap-2" role="search">
          <label className="relative min-w-64 flex-1">
            <span className="sr-only">جست‌وجو</span>
            <SearchIcon className="pointer-events-none absolute inset-s-3 top-1/2 size-4.5 -translate-y-1/2 text-ink-faint" />
            <input
              name="q"
              defaultValue={q}
              placeholder="نام بیمار، کد پرونده یا نام صاحب"
              className="w-full rounded-[10px] border border-line-control bg-white py-2.5 ps-10 pe-3 text-[15px] outline-none focus:border-brand-600 focus:ring-4 focus:ring-brand-600/12"
            />
          </label>
          <select
            name="species"
            defaultValue={species}
            aria-label="گونه"
            className="cursor-pointer rounded-[10px] border border-line-control bg-white px-3 py-2.5 text-[15px]"
          >
            <option value="">همه گونه‌ها</option>
            {options("species").map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <button className="btn btn-secondary">جست‌وجو</button>
        </form>
        {result.items.length === 0 ? (
          <EmptyState
            title={filtered ? "بیماری با این مشخصات پیدا نشد" : "هنوز بیماری ثبت نشده است"}
            action={!filtered && can(ctx, "patient.write") ? <ButtonLink href="/patients/new">پذیرش اولین بیمار</ButtonLink> : null}
          >
            {filtered ? "املای نام یا بخشی از شماره موبایل را امتحان کنید." : null}
          </EmptyState>
        ) : (
          <Table head={["بیمار / کد", "گونه و نژاد", "جنسیت", "صاحب اصلی / تماس"]}>
            {result.items.map((p) => (
              <Tr key={p.id}>
                <Td>
                  <span className="flex items-center gap-2.5">
                    <PetAvatar species={p.speciesCode} />
                    <span className="min-w-36">
                      <Link href={`/patients/${p.id}`} className="font-bold text-ink hover:text-brand-600">
                        {p.name}
                      </Link>
                      <span className="ltr num block whitespace-nowrap text-xs text-ink-faint">{p.localPatientCode}</span>
                    </span>
                  </span>
                </Td>
                <Td>
                  {p.speciesCode === "other" ? p.speciesOther : label("species", p.speciesCode)}
                  {p.breed ? <span className="text-ink-faint"> · {p.breed}</span> : null}
                </Td>
                <Td>{label("sex", p.sexCode)}</Td>
                <Td>
                  {p.ownerName}
                  <div className="ltr num text-xs text-ink-faint">{p.ownerMobile ? toFaDigits(p.ownerMobile) : ""}</div>
                </Td>
              </Tr>
            ))}
          </Table>
        )}
        {result.nextCursor ? (
          <div className="mt-5 text-center">
            <Link
              href={`/patients?${new URLSearchParams({ ...(q ? { q } : {}), ...(species ? { species } : {}), cursor: result.nextCursor })}`}
              className="btn btn-secondary"
            >
              نمایش موارد بیشتر
            </Link>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
