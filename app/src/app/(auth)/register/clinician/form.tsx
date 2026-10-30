"use client";

import { registerClinicianAction } from "@/app/actions/registration";
import { ActionForm, CheckboxGroup, FormMessage, JalaliDateField, SelectField, SubmitButton, TextAreaField, TextField } from "@/ui/form";
import { Full, FormSection } from "@/ui/form-section";
import { options } from "@/ui/labels";
import { AccountFields } from "../account-fields";

export function ClinicianRegisterForm({ centers }: { centers: { value: string; label: string }[] }) {
  return (
    <ActionForm action={registerClinicianAction} className="space-y-6">
      <FormMessage />
      <AccountFields title="حساب کاربری" />
      <FormSection title="مشخصات حرفه‌ای">
        <SelectField label="مرکز محل کار" name="organizationId" options={centers} placeholder="بعداً انتخاب می‌کنم" />
        <TextField label="شماره نظام دامپزشکی" name="profile.vetCouncilNumber" ltr />
        <TextField label="کد ملی" name="profile.nationalId" ltr inputMode="numeric" hint="فقط مدیر مرکز آن را می‌بیند." />
        <JalaliDateField label="تاریخ تولد" name="profile.birthDate" />
        <SelectField label="مدرک تحصیلی" name="profile.degreeCode" options={options("degree")} />
        <SelectField label="نوع همکاری" name="profile.employmentTypeCode" options={options("employment")} />
        <TextField label="موبایل کاری" name="profile.workMobile" ltr inputMode="tel" />
        <CheckboxGroup label="زمینه فعالیت" name="profile.activityAreas" options={options("activityArea")} className={Full} />
        <TextAreaField label="سابقه کاری" name="profile.experienceText" rows={2} className={Full} />
        <TextAreaField label="دوره‌های آموزشی و پژوهش‌های مرتبط با توانبخشی" name="profile.trainingCourses" rows={3} className={Full} />
      </FormSection>
      <SubmitButton>ثبت‌نام</SubmitButton>
    </ActionForm>
  );
}
