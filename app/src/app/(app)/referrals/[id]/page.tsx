import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { can } from "@/modules/auth/context";
import { listClinicians } from "@/modules/episodes/service";
import { getReferral, listOwnFacilities } from "@/modules/referrals/service";
import { formatDateTimeFa, formatJalali, todayIso, toFaDigits } from "@/shared/dates/jalali";
import { addDaysIso } from "@/shared/dates/zoned";
import { isAppError } from "@/shared/errors/app-error";
import { requireUser } from "@/shared/http/guard";
import { uploadReferralImageAction } from "@/app/actions/referrals";
import { NoticeBanner, SectionBanner } from "@/ui/banners";
import { Card, DefinitionList, Loading, StatusBadge } from "@/ui/components";
import { ageText, label, labels } from "@/ui/labels";
import { AcceptReferralForm, CancelReferralButton, DeclineReferralForm, ReferralFollowupForm } from "@/ui/referrals/decision-forms";
import { ImageGallery, ImageUploadForm } from "@/ui/referrals/imaging";
import { REFERRAL_TONE } from "@/ui/referrals/tone";
import { ToastOnMount } from "@/ui/toast";

export const metadata: Metadata = { title: "ارجاع" };

export default function ReferralPage({ params, searchParams }: PageProps<"/referrals/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Referral params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const str = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : null);

const Text = ({ value }: { value: unknown }) =>
  str(value) ? <p className="whitespace-pre-line text-[15px] leading-8 text-ink">{str(value)}</p> : <p className="text-sm text-ink-faint">ثبت نشده</p>;

function TextCard({ title, value }: { title: string; value: unknown }): ReactNode {
  return str(value) ? (
    <Card title={title}>
      <Text value={value} />
    </Card>
  ) : null;
}

async function Referral({ params, searchParams }: { params: PageProps<"/referrals/[id]">["params"]; searchParams: PageProps<"/referrals/[id]">["searchParams"] }) {
  const ctx = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const data = await getReferral(ctx, id).catch((err) => {
    if (isAppError(err) && (err.code === "NOT_FOUND" || err.code === "VALIDATION_ERROR" || err.code === "FORBIDDEN")) notFound();
    throw err;
  });
  const { referral: r, side, images } = data;
  const { patient: p, owner: o, clinical: c } = r.payload;
  const open = r.status === "submitted";
  const isTarget = side === "target";
  const internal = r.sourceOrganizationId === r.targetOrganizationId;
  // Imaging comes from the referring surgeon; the physiotherapy side only views it.
  const canUpload = open && (!isTarget || r.createdBy === ctx.userId);
  const canFollowup = isTarget && open && can(ctx, "referral.receive");
  const canAccept = isTarget && open && can(ctx, "episode.manage") && can(ctx, "patient.write");
  const [clinicians, facilities] = canAccept ? await Promise.all([listClinicians(ctx), listOwnFacilities(ctx)]) : [[], []];
  const imageErrors = Number(sp.imageErrors) || 0;
  const followupDueDate = r.followupDays && r.followupBaseDate ? addDaysIso(r.followupBaseDate, r.followupDays) : null;

  return (
    <div className="space-y-6">
      <Link href={`/referrals${isTarget ? "" : "?box=sent"}`} className="text-sm text-ink-muted hover:text-ink">
        بازگشت به ارجاع‌ها
      </Link>
      <SectionBanner
        title={`ارجاع ${str(p.name) ?? r.petName} برای فیزیوتراپی`}
        description={`${internal ? "بخش جراحی همین مرکز" : (data.sourceName ?? "")} ← ${data.targetName ?? ""} · ارسال ${formatDateTimeFa(r.submittedAt)}`}
        actions={
          <StatusBadge tone={REFERRAL_TONE[r.status as keyof typeof REFERRAL_TONE] ?? "neutral"} live={open}>
            {label("referralStatus", r.status)}
          </StatusBadge>
        }
      />

      {sp.sent === "1" && open && !isTarget ? (
        <ToastOnMount
          tone="success"
          title="ارجاع فرستاده شد."
          description={`${data.therapistName ? `${data.therapistName} و ` : ""}فیزیوتراپیست‌های ${data.targetName} آن را در صندوق ارجاع‌ها می‌بینند.`}
        />
      ) : null}
      {imageErrors > 0 ? (
        <NoticeBanner tone="warning" title={`${toFaDigits(imageErrors)} تصویر بارگذاری نشد`}>
          ارجاع ثبت شد. تصویرهای جامانده را از بخش «تصویربرداری تشخیصی» پایین همین صفحه دوباره اضافه کنید.
        </NoticeBanner>
      ) : null}
      {r.status === "declined" ? (
        <NoticeBanner tone="warning" title={`ارجاع در ${formatDateTimeFa(r.decidedAt)} رد شد`}>
          {r.decisionReason}
        </NoticeBanner>
      ) : null}
      {r.status === "cancelled" ? <NoticeBanner tone="info" title={`ارجاع در ${formatDateTimeFa(r.decidedAt)} لغو شد`} /> : null}
      {r.status === "accepted" ? (
        <NoticeBanner
          tone="success"
          title={`ارجاع در ${formatDateTimeFa(r.decidedAt)} پذیرفته شد`}
          action={isTarget && r.acceptedEpisodeId ? { href: `/episodes/${r.acceptedEpisodeId}`, label: "رفتن به دوره‌ی درمان" } : undefined}
        >
          {isTarget ? "پرونده و دوره‌ی درمان ساخته شد و تصاویر ارجاع به دوره منتقل شد." : "بیمار در مرکز فیزیوتراپی پذیرش شد."}
        </NoticeBanner>
      ) : null}

      {canFollowup ? (
        <Card
          title="پیگیری تماس و تأیید وقت"
          description="اگر سرپرست هنوز برای تعیین وقت تماس نگرفته است، یادآوری ۱ هفته یا ۲ هفته بعد را ثبت کنید تا در روز موعود پیامک یادآوری ارسال شود."
        >
          {followupDueDate ? (
            <div className="mb-4 rounded-xl bg-surface px-4 py-3 text-sm ring-1 ring-line-soft">
              <p className="font-bold text-ink">
                یادآوری {r.followupDays === 7 ? "۱ هفته" : "۲ هفته"} بعد فعال است · سررسید:{" "}
                <span className="num">{formatJalali(followupDueDate)}</span>
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                ثبت‌شده توسط {data.followupSetterName ?? "همکار مرکز"} در {formatDateTimeFa(r.followupSetAt)}
                {r.followupSentCount > 0 ? ` · ${toFaDigits(r.followupSentCount)} نوبت پیامک ارسال شده` : " · در انتظار سررسید"}
              </p>
            </div>
          ) : null}
          <ReferralFollowupForm referralId={r.id} currentDays={r.followupDays ?? null} />
        </Card>
      ) : null}

      {canAccept ? (
        <Card title="پذیرش ارجاع" description="با پذیرش، پرونده‌ی بیمار (یا افزودن به پرونده‌ی موجود) و دوره‌ی درمان با همین اطلاعات ساخته می‌شود و به نوبت‌دهی می‌روید.">
          <AcceptReferralForm
            referralId={r.id}
            today={todayIso()}
            clinicians={clinicians.map((x) => ({ value: x.id, label: x.fullName }))}
            facilities={facilities.map((f) => ({ value: f.id, label: f.name }))}
            defaultClinicianId={r.targetTherapistId ?? (ctx.roleCode === "clinician" ? ctx.userId : undefined)}
          />
          <details className="mt-5 border-t border-line-soft pt-4">
            <summary className="cursor-pointer text-sm font-semibold text-danger">رد این ارجاع</summary>
            <div className="mt-3">
              <DeclineReferralForm referralId={r.id} />
            </div>
          </details>
        </Card>
      ) : null}

      <Card title="ارجاع‌دهنده">
        <DefinitionList
          items={[
            { label: "از", value: internal ? `بخش جراحی (${data.sourceName})` : data.sourceName },
            { label: "پزشک ارجاع‌دهنده", value: data.creatorName },
            { label: "تماس", value: data.creatorMobile ? <span className="ltr num">{toFaDigits(data.creatorMobile)}</span> : "—" },
            { label: "مرکز فیزیوتراپی", value: data.targetName },
            { label: "فیزیوتراپیست", value: data.therapistName ?? "هر فیزیوتراپیست مرکز" },
          ]}
        />
        {str(r.referrerNote) ? (
          <div className="mt-5 rounded-2xl bg-surface p-4 ring-1 ring-line-soft">
            <p className="mb-1 text-xs font-semibold text-ink-muted">توضیح ارجاع</p>
            <Text value={r.referrerNote} />
          </div>
        ) : null}
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="مشخصات بیمار">
          <DefinitionList
            items={[
              { label: "نام حیوان", value: str(p.name) },
              { label: "گونه", value: str(p.speciesOther) ?? label("species", str(p.speciesCode)) },
              { label: "جنسیت", value: label("sex", str(p.sexCode)) },
              { label: "نژاد", value: str(p.breed) ?? "—" },
              { label: "تاریخ تولد", value: formatJalali(str(p.birthDate)) },
              { label: "سن", value: ageText(str(p.ageText)) ?? (p.estimatedAgeMonths != null ? `${toFaDigits(String(p.estimatedAgeMonths))} ماه` : "—") },
              { label: "عقیم شده", value: label("neuter", str(p.neuterStatus)) },
            ]}
          />
        </Card>
        <Card title="مشخصات سرپرست">
          <DefinitionList
            items={[
              { label: "نام", value: str(o.fullName) },
              { label: "شماره همراه", value: str(o.mobile) ? <span className="ltr num">{toFaDigits(String(o.mobile))}</span> : "—" },
              { label: "تلفن تماس", value: str(o.phone) ? <span className="ltr num">{toFaDigits(String(o.phone))}</span> : "—" },
              { label: "آدرس", value: str(o.address) ?? "—" },
            ]}
          />
        </Card>
      </div>

      <Card title="اطلاعات پذیرش">
        <DefinitionList
          items={[
            { label: "تشخیص", value: str(c.diagnosisText) },
            { label: "عضو هدف", value: labels("targetBody", Array.isArray(c.targetBodyCodes) ? (c.targetBodyCodes as string[]) : null, str(c.targetBodyCode)) },
            { label: "وزن", value: c.weightKg != null && c.weightKg !== "" ? `${toFaDigits(String(c.weightKg))} کیلوگرم` : "—" },
            { label: "تاریخ جراحی", value: formatJalali(str(c.surgeryDate)) },
            { label: "شروع علائم", value: formatJalali(str(c.onsetDate)) },
            { label: "ارجاع", value: label("referral", str(c.referralSource) ?? (internal ? "surgery_ward" : "other")) },
          ]}
        />
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <TextCard title="عمل جراحی انجام شده" value={c.surgeryPerformed} />
        <TextCard title="History" value={c.historyText} />
        <TextCard title="Animal Finding" value={c.findingsText} />
        <TextCard title="Surgery Description" value={c.surgeryDescription} />
        <TextCard title="Note" value={c.notes} />
        <TextCard title="Prescription" value={c.prescription} />
        <TextCard title="داروها و موارد احتیاط" value={[str(c.medications), str(c.precautions)].filter(Boolean).join("\n\n")} />
      </div>

      <Card title="تصویربرداری تشخیصی" description={images.length ? `${toFaDigits(images.length)} فایل؛ با کلیک، اندازه‌ی کامل باز می‌شود.` : undefined}>
        <ImageGallery images={images} empty="تصویری همراه این ارجاع فرستاده نشده است." />
        {canUpload ? (
          <div className="mt-5 border-t border-line-soft pt-5">
            <h3 className="mb-3 text-sm font-bold text-ink">افزودن تصویر</h3>
            <ImageUploadForm action={uploadReferralImageAction.bind(null, r.id)} />
          </div>
        ) : null}
      </Card>

      {!isTarget && open ? (
        <Card title="لغو ارجاع" description="تا وقتی مرکز فیزیوتراپی ارجاع را نپذیرفته، می‌توانید آن را لغو کنید.">
          <CancelReferralButton referralId={r.id} />
        </Card>
      ) : null}
    </div>
  );
}
