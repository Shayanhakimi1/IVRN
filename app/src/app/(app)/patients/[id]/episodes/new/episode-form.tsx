"use client";

import { createEpisodeAction } from "@/app/actions/clinical";
import { ActionForm, CheckboxGroup, FormMessage, JalaliDateField, SelectField, SubmitButton, TextAreaField, TextField } from "@/ui/form";
import { Full, FormSection } from "@/ui/form-section";
import { options } from "@/ui/labels";

type Option = { value: string; label: string };

/** «مسیر بالینی»: several can be ticked, e.g. a case with both neurological and orthopedic problems. */
const TRACKS = options("track").filter((o) => o.value !== "combined");

/** Requirements §6.1 `episode.comorbidities`: a multiple choice plus free text («سایر»). */
const COMORBIDITIES = ["آرتروز", "بیماری قلبی", "بیماری کلیوی", "بیماری غدد (دیابت، کوشینگ)", "چاقی", "تومور / نئوپلازی", "بیماری پوستی", "بیماری عصبی"].map((v) => ({
  value: v,
  label: v,
}));

export function EpisodeForm(props: {
  patientId: string;
  today: string;
  currentUserId?: string;
  clinicians: Option[];
  facilities: Option[];
}) {
  return (
    <ActionForm action={createEpisodeAction.bind(null, props.patientId)} className="space-y-6">
      <FormMessage />
      {/* First the fields of the legacy Admission.aspx, in its order and wording. */}
      <FormSection title="اطلاعات پذیرش" columns={3}>
        <TextField label="وزن (کیلوگرم)" name="weightKg" inputMode="decimal" ltr />
        <SelectField label="ارجاع" name="referralSource" options={options("referral")} placeholder="—" />
        <CheckboxGroup label="عضو هدف" name="targetBodyCodes" options={options("targetBody")} className={Full} />
        <TextAreaField label="عمل جراحی انجام شده" name="surgeryPerformed" rows={2} className={Full} />
        <TextAreaField label="تشخیص" name="diagnosisText" required rows={2} className={Full} />
      </FormSection>

      <FormSection title="اطلاعات جراحی" columns={3}>
        <TextAreaField label="History" name="historyText" className={Full} />
        <TextAreaField label="Animal Finding" name="findingsText" className={Full} />
        <TextAreaField label="Surgery Description" name="surgeryDescription" className={Full} />
        <TextAreaField label="Note" name="notes" rows={2} className={Full} />
        <TextAreaField label="Prescription" name="prescription" rows={2} className={Full} />
      </FormSection>

      {/* Fields the new system needs beyond the legacy form. */}
      <FormSection title="اطلاعات دوره درمان" columns={3}>
        <CheckboxGroup label="مسیر بالینی" name="tracks" required options={TRACKS} className={Full} />
        <JalaliDateField label="تاریخ شروع دوره" name="startDate" required defaultIso={props.today} />
        <SelectField label="درمانگر مسئول" name="responsibleClinicianId" required options={props.clinicians} defaultValue={props.currentUserId} />
        {props.facilities.length > 1 ? <SelectField label="شعبه" name="facilityId" required options={props.facilities} /> : null}
        <JalaliDateField label="تاریخ جراحی" name="surgeryDate" />
        <JalaliDateField label="تاریخ شروع علائم" name="onsetDate" />
        <TextField label="کد تشخیص" name="diagnosisCode" ltr hint="اختیاری" />
        <CheckboxGroup label="بیماری‌های همراه" name="comorbidities" options={COMORBIDITIES} className={Full} />
        <TextField label="سایر بیماری‌های همراه" name="comorbiditiesOther" className={Full} placeholder="مثلاً هیپوتیروئیدی، آتوپی؛ چند مورد را با «،» جدا کنید" />
        <TextAreaField
          label="داروهای اعلام‌شده"
          name="medications"
          rows={2}
          className={Full}
          placeholder="مثلاً ملوکسیکام ۰٫۱ میلی‌گرم/کیلوگرم روزانه از ۱۴۰۵/۰۷/۱۰"
          hint="فقط آنچه دامپزشک یا صاحب حیوان اعلام کرده؛ سامانه توصیه‌ی دارویی نمی‌دهد."
        />
        <JalaliDateField label="تاریخ بازبینی داروها" name="medicationsReviewedOn" />
        <TextAreaField label="موارد احتیاط یا منع درمان" name="precautions" rows={2} className={Full} placeholder="مثلاً پلاک فلزی در تیبیای راست؛ اولتراسوند با شدت بالا ممنوع" />
      </FormSection>

      <SubmitButton>ثبت و تعیین وقت</SubmitButton>
    </ActionForm>
  );
}
