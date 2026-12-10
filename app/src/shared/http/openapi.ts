import { z } from "zod";
import { ACCOUNT_VIEWS, decideClinicianInput, manageAccountInput } from "@/modules/accounts/service";
import { amendInput, createAssessmentInput, saveDraftInput } from "@/modules/assessments/service";
import { listAuditInput } from "@/modules/audit/service";
import { billingSettingsInput, voidInvoiceInput } from "@/modules/billing/service";
import { modalityDefinitionInput } from "@/modules/modalities/service";
import { markReadInput } from "@/modules/notifications/service";
import { createExportInput } from "@/modules/exports/service";
import { createMemberAccountInput } from "@/modules/memberships/service";
import { acceptReferralInput, createReferralInput, declineReferralInput, scheduleReferralFollowupInput } from "@/modules/referrals/service";
import { goalInput, goalUpdateInput } from "@/modules/goals/service";
import { measureInput } from "@/modules/measures/service";
import { fieldInput, sectionsInput, templateInput } from "@/modules/templates/service";
import { changeInput, resetInput } from "@/modules/auth/passwords";
import type { Permission } from "@/modules/auth/permissions";
import { loginInput } from "@/modules/auth/service";
import { createEpisodeInput, listEpisodesInput, updateEpisodeInput } from "@/modules/episodes/service";
import { decideMembershipInput, leaveOrganizationInput, registerClinicianInput } from "@/modules/memberships/service";
import { decideOrganizationInput, facilityInput, ownCenterInput, registerOrganizationInput, updateOrganizationInput } from "@/modules/organizations/service";
import { createPatientInput, ownerFields, patientFields, searchPatientsInput } from "@/modules/patients/service";
import { homeExerciseInput, stopHomeExerciseInput } from "@/modules/sessions/home-exercises";
import {
  cancelSessionInput,
  listSessionsInput,
  modalityInput,
  recordSessionInput,
  rescheduleSessionInput,
  scheduleSessionInput,
} from "@/modules/sessions/service";
import { clinicalEvaluationEnabled, EVALUATION_API_PATHS } from "@/shared/config/features";
import { DOCUMENT_KINDS } from "@/shared/db/schema/codes";

/**
 * The API description (docs/p1/04-api-contract.md), generated from the Zod schemas the
 * services validate with — so the documentation cannot drift from the behavior.
 * tests/integration/openapi.test.ts checks that every route file is listed here.
 */
type Method = "get" | "post" | "put" | "patch" | "delete";

export type Endpoint = {
  method: Method;
  path: string;
  summary: string;
  tag: string;
  /** Required permission; "session" = any signed-in user; "public" = no session. */
  access: Permission | "session" | "public" | "signed-link";
  body?: z.ZodType;
  multipart?: Record<string, string>;
  query?: z.ZodType;
  status?: number;
};

const uuid = z.uuid();
const orgId = z.object({ organizationId: uuid });

export const ENDPOINTS: Endpoint[] = [
  // Auth & account
  { method: "post", path: "/auth/login", summary: "ورود و ساخت نشست (کوکی HttpOnly)", tag: "auth", access: "public", body: loginInput },
  { method: "post", path: "/auth/logout", summary: "خروج و ابطال نشست", tag: "auth", access: "public" },
  { method: "post", path: "/auth/active-organization", summary: "انتخاب مرکز فعال نشست", tag: "auth", access: "session", body: orgId },
  { method: "get", path: "/me", summary: "کاربر فعلی، عضویت‌ها و مجوزها", tag: "auth", access: "session" },
  { method: "post", path: "/me/password", summary: "تغییر رمز (نشست‌های دیگر بسته می‌شوند)", tag: "auth", access: "session", body: changeInput },
  { method: "post", path: "/me/membership-requests", summary: "درخواست عضویت در یک مرکز تأییدشده", tag: "auth", access: "session", body: orgId, status: 201 },
  { method: "post", path: "/me/own-centers", summary: "ثبت مرکزی که در سامانه نیست (درمانگر سیار یا مستقل)؛ درمانگر مدیر آن", tag: "auth", access: "session", body: ownCenterInput, status: 201 },
  {
    method: "post",
    path: "/me/memberships/{organizationId}/leave",
    summary: "خروج از مرکز یا لغو درخواست عضویت؛ تنها مدیر فعال مرکز نمی‌تواند خارج شود",
    tag: "auth",
    access: "session",
    body: leaveOrganizationInput,
  },
  { method: "get", path: "/me/documents", summary: "مدارک من (با لینک‌های زمان‌دار)", tag: "files", access: "session" },
  {
    method: "post",
    path: "/me/documents",
    summary: "بارگذاری مدرک (PDF یا تصویر، حداکثر ۸ مگابایت)",
    tag: "files",
    access: "session",
    multipart: { file: "binary", documentKind: DOCUMENT_KINDS.join(" | ") },
    status: 201,
  },
  { method: "delete", path: "/me/documents/{id}", summary: "حذف مدرک خودم", tag: "files", access: "session" },
  { method: "post", path: "/users/{id}/password-reset-link", summary: "ساخت لینک یک‌بارمصرف بازنشانی رمز برای یک عضو", tag: "auth", access: "member.manage", status: 201 },
  { method: "get", path: "/password-resets/{token}", summary: "بررسی اعتبار لینک بازنشانی", tag: "auth", access: "public" },
  { method: "post", path: "/password-resets/{token}", summary: "تعیین رمز جدید با لینک بازنشانی", tag: "auth", access: "public", body: resetInput },

  // Registration & platform
  { method: "post", path: "/registrations/organization", summary: "ثبت مرکز (در انتظار تأیید)", tag: "registration", access: "public", body: registerOrganizationInput, status: 201 },
  { method: "post", path: "/registrations/clinician", summary: "ثبت درمانگر و درخواست عضویت، یا ثبت مرکزی که در سامانه نیست (newCenter)", tag: "registration", access: "public", body: registerClinicianInput, status: 201 },
  { method: "get", path: "/organizations/directory", summary: "فهرست مراکز تأییدشده برای درخواست عضویت", tag: "registration", access: "public" },
  {
    method: "get",
    path: "/admin/organizations",
    summary: "مراکز برای بررسی مدیر سامانه",
    tag: "platform",
    access: "platform.org.approve",
    query: z.object({ approvalStatus: z.enum(["pending", "approved", "rejected", "suspended"]).optional() }),
  },
  {
    method: "post",
    path: "/admin/organizations/{id}/{action}",
    summary: "تأیید، رد یا تعلیق مرکز (action: approve | reject | suspend)",
    tag: "platform",
    access: "platform.org.approve",
    body: decideOrganizationInput.pick({ note: true }),
  },
  {
    method: "get",
    path: "/admin/accounts",
    summary: "همه‌ی حساب‌ها و مراکز برای مدیر سامانه",
    tag: "platform",
    access: "platform.account.review",
    query: z.object({ view: z.enum(ACCOUNT_VIEWS).optional(), q: z.string().optional(), page: z.number().int().optional() }),
  },
  {
    method: "post",
    path: "/admin/clinicians/{id}/{action}",
    summary: "تأیید، رد یا تعلیق حساب درمانگر (action: approve | reject | suspend)",
    tag: "platform",
    access: "platform.account.review",
    body: decideClinicianInput.pick({ note: true }),
  },
  {
    method: "post",
    path: "/admin/accounts/{id}/{action}",
    summary: "تعلیق، فعال‌سازی دوباره یا حذف هر حساب (action: suspend | reactivate | delete؛ حذف با confirm: true)",
    tag: "platform",
    access: "platform.account.review",
    body: manageAccountInput.pick({ note: true, confirm: true }),
  },

  // Organization
  { method: "get", path: "/organization", summary: "مشخصات مرکز فعال", tag: "organization", access: "session" },
  { method: "patch", path: "/organization", summary: "ویرایش مشخصات مرکز", tag: "organization", access: "org.manage", body: updateOrganizationInput },
  { method: "put", path: "/organization/logo", summary: "جایگزینی لوگو (PNG/JPEG/WebP، حداکثر ۲ مگابایت)", tag: "organization", access: "org.manage", multipart: { file: "binary" } },
  { method: "delete", path: "/organization/logo", summary: "حذف لوگو", tag: "organization", access: "org.manage" },
  { method: "get", path: "/facilities", summary: "شعبه‌های مرکز", tag: "organization", access: "session" },
  { method: "post", path: "/facilities", summary: "افزودن شعبه", tag: "organization", access: "org.manage", body: facilityInput, status: 201 },
  {
    method: "patch",
    path: "/facilities/{id}",
    summary: "ویرایش یا غیرفعال‌سازی شعبه (حداقل یک شعبه فعال می‌ماند)",
    tag: "organization",
    access: "org.manage",
    body: facilityInput.omit({ code: true }).partial().extend({ status: z.enum(["active", "inactive"]).optional() }),
  },

  // Members
  { method: "get", path: "/memberships", summary: "اعضا و درخواست‌های عضویت", tag: "members", access: "member.manage", query: z.object({ status: z.enum(["pending", "active", "disabled"]).optional() }) },
  { method: "patch", path: "/memberships/{id}", summary: "تغییر نقش یا شعبه‌های یک عضو", tag: "members", access: "member.manage", body: decideMembershipInput.omit({ action: true }) },
  { method: "post", path: "/memberships/{id}/{action}", summary: "تأیید یا غیرفعال‌سازی عضویت (action: approve | disable)", tag: "members", access: "member.manage", body: decideMembershipInput.omit({ action: true }) },
  { method: "get", path: "/members/{userId}/clinician-profile", summary: "پروفایل حرفه‌ای عضو یا متقاضی", tag: "members", access: "member.manage" },
  { method: "get", path: "/member-documents", summary: "مدارک اعضا و متقاضیان، به تفکیک کاربر", tag: "files", access: "member.manage" },

  // Clinical
  { method: "get", path: "/owners", summary: "جست‌وجوی صاحبان", tag: "patients", access: "owner.read", query: z.object({ q: z.string().optional() }) },
  { method: "get", path: "/owners/{id}", summary: "صاحب و حیواناتش", tag: "patients", access: "owner.read" },
  { method: "patch", path: "/owners/{id}", summary: "ویرایش صاحب", tag: "patients", access: "owner.write", body: ownerFields.partial() },
  { method: "get", path: "/patients", summary: "جست‌وجوی بیماران (صفحه‌بندی با cursor)", tag: "patients", access: "patient.read", query: searchPatientsInput },
  {
    method: "post",
    path: "/patients",
    summary: "پذیرش بیمار؛ در صورت شباهت 409 با فهرست موارد مشابه",
    tag: "patients",
    access: "patient.write",
    body: createPatientInput,
    status: 201,
  },
  { method: "get", path: "/patients/{id}", summary: "پرونده بیمار", tag: "patients", access: "patient.read" },
  { method: "patch", path: "/patients/{id}", summary: "ویرایش بیمار", tag: "patients", access: "patient.write", body: patientFields },
  { method: "get", path: "/patients/{id}/episodes", summary: "دوره‌های درمان بیمار", tag: "episodes", access: "episode.read", query: listEpisodesInput },
  { method: "post", path: "/patients/{id}/episodes", summary: "شروع دوره درمان", tag: "episodes", access: "episode.manage", body: createEpisodeInput, status: 201 },
  { method: "get", path: "/episodes", summary: "کیس‌های مرکز (فیلتر وضعیت)", tag: "episodes", access: "episode.read", query: listEpisodesInput },
  { method: "get", path: "/episodes/{id}", summary: "جزئیات دوره درمان", tag: "episodes", access: "episode.read" },
  { method: "patch", path: "/episodes/{id}", summary: "ویرایش، توقف یا ترخیص دوره", tag: "episodes", access: "episode.manage", body: updateEpisodeInput },
  { method: "get", path: "/clinicians", summary: "درمانگران فعال مرکز", tag: "episodes", access: "episode.read" },

  // Sessions (P4)
  { method: "get", path: "/sessions", summary: "تقویم نوبت‌ها در روزهای محلی مرکز", tag: "sessions", access: "session.schedule", query: listSessionsInput },
  {
    method: "post",
    path: "/episodes/{id}/sessions",
    summary: "ثبت نوبت. تداخل درمانگر: 409 SCHEDULE_OVERLAP؛ جلسه‌ی دوم همان روز: 409 SAME_DAY_SESSION",
    tag: "sessions",
    access: "session.schedule",
    body: scheduleSessionInput,
    status: 201,
  },
  { method: "get", path: "/episodes/{id}/sessions", summary: "جلسه‌های یک دوره", tag: "sessions", access: "episode.read" },
  { method: "get", path: "/sessions/{id}", summary: "جزئیات جلسه و خدمات آن", tag: "sessions", access: "episode.read" },
  { method: "patch", path: "/sessions/{id}", summary: "ثبت انجام و یادداشت‌های جلسه (پس از نهایی‌سازی با amendReason)", tag: "sessions", access: "session.record", body: recordSessionInput },
  {
    method: "post",
    path: "/sessions/{id}/{action}",
    summary: "action: cancel | no-show (دلیل لازم) · finalize · reschedule",
    tag: "sessions",
    access: "session.schedule",
    body: z.union([cancelSessionInput.omit({ kind: true }), rescheduleSessionInput]),
  },
  { method: "post", path: "/sessions/{id}/modalities", summary: "افزودن خدمت/مدالیته با پارامترهای اعتبارسنجی‌شده", tag: "sessions", access: "session.record", body: modalityInput, status: 201 },
  {
    method: "patch",
    path: "/session-modalities/{id}",
    summary: "ثبت خدمات درمانی: عضو هدف، ارزیابی پیشرفت، زمان تمرین، هزینه و پارامترها",
    tag: "sessions",
    access: "session.record",
    body: modalityInput.omit({ modalityDefinitionId: true }),
  },
  { method: "delete", path: "/session-modalities/{id}", summary: "حذف خدمت (فقط پیش از نهایی‌سازی)", tag: "sessions", access: "session.record" },
  {
    method: "get",
    path: "/episodes/{id}/day-bookings",
    summary: "وقت‌های ثبت‌شده‌ی مرکز در یک تاریخ و خدمات این بیمار در آن روز",
    tag: "sessions",
    access: "session.schedule",
    query: z.object({ date: z.iso.date() }),
  },
  { method: "get", path: "/modality-definitions", summary: "خدماتی که مرکز ارائه می‌دهد، با پارامترها", tag: "sessions", access: "session" },
  { method: "post", path: "/modality-definitions", summary: "خدمت اختصاصی مرکز با پارامترهای فنی", tag: "sessions", access: "template.manage", body: modalityDefinitionInput, status: 201 },
  { method: "get", path: "/modality-definitions/catalog", summary: "کاتالوگ کامل مرکز: پایه (با وضعیت پنهان)، اختصاصی، نسخه‌های بایگانی، تعداد استفاده و تعرفه", tag: "sessions", access: "session" },
  { method: "put", path: "/modality-definitions/{id}", summary: "ویرایش خدمت مرکز؛ پارامتر تازه برای خدمت استفاده‌شده نسخه‌ی جدید می‌سازد", tag: "sessions", access: "template.manage", body: modalityDefinitionInput },
  { method: "post", path: "/modality-definitions/{id}/{action}", summary: "action: retire | activate (خدمت مرکز) · hide | show (خدمت پایه برای این مرکز)", tag: "sessions", access: "template.manage" },
  { method: "get", path: "/therapists", summary: "درمانگران و دستیاران فعال", tag: "sessions", access: "session.schedule" },
  { method: "get", path: "/episodes/{id}/home-exercises", summary: "تمرین‌های در منزل دوره", tag: "sessions", access: "episode.read" },
  { method: "post", path: "/episodes/{id}/home-exercises", summary: "تجویز تمرین در منزل", tag: "sessions", access: "home_exercise.manage", body: homeExerciseInput, status: 201 },
  { method: "post", path: "/home-exercises/{id}/stop", summary: "توقف تمرین با دلیل", tag: "sessions", access: "home_exercise.manage", body: stopHomeExerciseInput },
  {
    method: "post",
    path: "/exercise-guides/{id}/uploads",
    summary: "شروع بارگذاری تکه‌تکه‌ی فیلم یا عکس (برای اینترنت موبایل): بدنه { name, size, caption } ← { uploadId, chunkSize }",
    tag: "sessions",
    access: "exercise_library.manage",
    status: 201,
  },
  { method: "get", path: "/media-uploads/{uploadId}", summary: "مقداری از فایل که به سرور رسیده: { received, size }", tag: "sessions", access: "exercise_library.manage" },
  {
    method: "put",
    path: "/media-uploads/{uploadId}",
    summary: "یک تکه از فایل در بدنه، در ?offset= ← { received }؛ تکه‌ی تکراری یک بار حساب می‌شود و جای نادرست ۴۰۹ با received می‌گیرد",
    tag: "sessions",
    access: "exercise_library.manage",
  },
  { method: "delete", path: "/media-uploads/{uploadId}", summary: "لغو بارگذاری نیمه‌تمام", tag: "sessions", access: "exercise_library.manage" },
  {
    method: "post",
    path: "/media-uploads/{uploadId}/complete",
    summary: "پایان بارگذاری: نوع واقعی فایل بررسی و به تمرین اضافه می‌شود ← { id, kind }",
    tag: "sessions",
    access: "exercise_library.manage",
    status: 201,
  },
  {
    method: "post",
    path: "/exercise-guides/{id}/media",
    summary: "بارگذاری فیلم یا عکس تمرین؛ بدنه خود فایل است (نه فرم)، ?name=نام فایل و ?caption=شرح؛ حداکثر ۲۰۰ مگابایت",
    tag: "sessions",
    access: "exercise_library.manage",
    status: 201,
  },
  { method: "delete", path: "/home-exercises/{id}", summary: "حذف تمرین (فقط در روز ثبت)", tag: "sessions", access: "home_exercise.manage" },

  // Measures, form builder, assessments, goals (P3)
  { method: "get", path: "/measure-definitions", summary: "کاتالوگ معیارهای بالینی (مرکز + تعریف‌های مشترک برداشته‌نشده)", tag: "assessments", access: "session", query: z.object({ status: z.enum(["draft", "published", "retired"]).optional() }) },
  { method: "post", path: "/measure-definitions", summary: "تعریف معیار جدید مرکز (پیش‌نویس)", tag: "assessments", access: "template.manage", body: measureInput, status: 201 },
  { method: "get", path: "/measure-definitions/{id}", summary: "یک تعریف معیار", tag: "assessments", access: "session" },
  { method: "patch", path: "/measure-definitions/{id}", summary: "ویرایش پیش‌نویس معیار مرکز", tag: "assessments", access: "template.manage", body: measureInput.partial() },
  { method: "post", path: "/measure-definitions/{id}/{action}", summary: "action: adopt | publish | new-version | retire", tag: "assessments", access: "template.manage" },
  { method: "get", path: "/form-templates/starters", summary: "فرم‌های ارزیابی آماده (مشترک، ارتوپدی، نورولوژی، آرتروز، مدیریت وزن)", tag: "assessments", access: "session" },
  { method: "post", path: "/form-templates/starters/{key}", summary: "وارد کردن فرم آماده به‌صورت پیش‌نویس؛ معیارهایش به‌صورت پیش‌نویس برداشته می‌شوند", tag: "assessments", access: "template.manage", status: 201 },
  { method: "get", path: "/form-templates", summary: "فرم‌های ارزیابی و آخرین نسخه‌ها", tag: "assessments", access: "session", query: z.object({ track: z.string().optional(), includeInactive: z.boolean().optional() }) },
  { method: "post", path: "/form-templates", summary: "فرم جدید با نسخه‌ی پیش‌نویس ۱", tag: "assessments", access: "template.manage", body: templateInput, status: 201 },
  { method: "get", path: "/form-templates/{id}", summary: "فرم و نسخه‌هایش", tag: "assessments", access: "session" },
  { method: "patch", path: "/form-templates/{id}", summary: "ویرایش یا غیرفعال‌سازی فرم", tag: "assessments", access: "template.manage", body: templateInput.partial().extend({ status: z.enum(["active", "inactive"]).optional() }) },
  { method: "post", path: "/form-templates/{id}/versions", summary: "نسخه‌ی پیش‌نویس تازه از آخرین نسخه‌ی منتشرشده", tag: "assessments", access: "template.manage", status: 201 },
  { method: "get", path: "/form-template-versions/{id}", summary: "نسخه با فیلدها یا snapshot منتشرشده", tag: "assessments", access: "session" },
  { method: "patch", path: "/form-template-versions/{id}", summary: "بخش‌های نسخه‌ی پیش‌نویس", tag: "assessments", access: "template.manage", body: sectionsInput },
  { method: "post", path: "/form-template-versions/{id}/publish", summary: "انتشار: اعتبارسنجی، ساخت snapshot تغییرناپذیر و ممیزی", tag: "assessments", access: "template.publish" },
  { method: "post", path: "/form-template-versions/{id}/fields", summary: "افزودن فیلد به پیش‌نویس", tag: "assessments", access: "template.manage", body: fieldInput, status: 201 },
  { method: "patch", path: "/form-template-versions/{id}/fields/{fieldId}", summary: "ویرایش فیلد پیش‌نویس", tag: "assessments", access: "template.manage", body: fieldInput },
  { method: "delete", path: "/form-template-versions/{id}/fields/{fieldId}", summary: "حذف فیلد پیش‌نویس", tag: "assessments", access: "template.manage" },
  { method: "get", path: "/episodes/{id}/assessments", summary: "ارزیابی‌های دوره", tag: "assessments", access: "episode.read" },
  { method: "post", path: "/episodes/{id}/assessments", summary: "ایجاد ارزیابی پیش‌نویس با آخرین نسخه‌ی منتشرشده‌ی فرم", tag: "assessments", access: "assessment.create", body: createAssessmentInput, status: 201 },
  { method: "get", path: "/assessments", summary: "فهرست ارزیابی‌ها", tag: "assessments", access: "episode.read" },
  { method: "get", path: "/assessments/{id}", summary: "ارزیابی با snapshot فرم، پاسخ‌ها و اصلاحیه‌ها", tag: "assessments", access: "episode.read" },
  { method: "patch", path: "/assessments/{id}", summary: "ذخیره‌ی پیش‌نویس (ناقص مجاز). هر پاسخ: مقدار یا missing (not_assessed | not_assessable | not_available)", tag: "assessments", access: "assessment.create", body: saveDraftInput },
  { method: "post", path: "/assessments/{id}/finalize", summary: "نهایی‌سازی: بررسی فیلدهای الزامی و قفل", tag: "assessments", access: "assessment.finalize" },
  { method: "post", path: "/assessments/{id}/amendments", summary: "اصلاحیه با دلیل اجباری؛ مقدار قبلی حفظ می‌شود", tag: "assessments", access: "assessment.amend", body: amendInput, status: 201 },
  { method: "get", path: "/episodes/{id}/goals", summary: "اهداف دوره با آخرین مقدار اندازه‌گیری‌شده", tag: "assessments", access: "episode.read" },
  { method: "post", path: "/episodes/{id}/goals", summary: "هدف درمان (معیار، پایه، هدف، واحد، جهت، موعد)", tag: "assessments", access: "goal.manage", body: goalInput, status: 201 },
  { method: "get", path: "/goals", summary: "اهداف مرکز", tag: "assessments", access: "episode.read" },
  { method: "patch", path: "/goals/{id}", summary: "تغییر هدف با دلیل (ثبت در تاریخچه)", tag: "assessments", access: "goal.manage", body: goalUpdateInput },
  { method: "get", path: "/goals/{id}/revisions", summary: "تاریخچه‌ی تغییرات هدف", tag: "assessments", access: "episode.read" },

  // Referrals and diagnostic imaging (D-23)
  { method: "get", path: "/referrals", summary: "ارجاع‌ها (box: inbox | sent)", tag: "referrals", access: "session", query: z.object({ box: z.enum(["inbox", "sent"]).optional(), status: z.string().optional() }) },
  { method: "post", path: "/referrals", summary: "ارجاع برای فیزیوتراپی (فیلدهای فرم پذیرش)", tag: "referrals", access: "referral.create", body: createReferralInput, status: 201 },
  { method: "get", path: "/referral-targets", summary: "مراکز پذیرنده‌ی ارجاع و فیزیوتراپیست‌هایشان", tag: "referrals", access: "referral.create" },
  { method: "get", path: "/referrals/{id}", summary: "جزئیات ارجاع با تصاویر (لینک امضاشده)", tag: "referrals", access: "session" },
  { method: "post", path: "/referrals/{id}/{action}", summary: "action: accept (پذیرش؛ پرونده و دوره ساخته می‌شود) | decline | cancel | followup (۷ یا ۱۴ روز)", tag: "referrals", access: "referral.receive", body: acceptReferralInput.or(declineReferralInput).or(scheduleReferralFollowupInput) },
  { method: "post", path: "/referrals/{id}/images", summary: "تصویربرداری تشخیصی ارجاع (فقط ارجاع‌دهنده، پیش از تصمیم)", tag: "referrals", access: "referral.create", multipart: { file: "binary", kind: "radiograph | ultrasound | echocardiography | ct | mri | other", caption: "string", takenOn: "date" }, status: 201 },
  { method: "get", path: "/episodes/{id}/images", summary: "تصویربرداری تشخیصی دوره (فقط مشاهده)", tag: "referrals", access: "episode.read" },
  { method: "post", path: "/member-accounts", summary: "ساخت حساب عضو با لینک یک‌بارمصرف تعیین رمز", tag: "members", access: "member.manage", body: createMemberAccountInput, status: 201 },

  // Billing (D-24)
  { method: "get", path: "/billing/settings", summary: "تعرفه‌ی خدمات و اجازه‌ی تغییر هزینه", tag: "billing", access: "session" },
  { method: "put", path: "/billing/settings", summary: "ثبت تعرفه‌ها (ریال)", tag: "billing", access: "billing.manage", body: billingSettingsInput },
  { method: "get", path: "/episodes/{id}/billing", summary: "صورت‌حساب هر روز جلسه‌ی دوره: خدمات، هزینه، جمع و فاکتورها", tag: "billing", access: "billing.issue" },
  { method: "get", path: "/episodes/{id}/invoices", summary: "فاکتورهای دوره با لینک صاحب حیوان", tag: "billing", access: "billing.issue" },
  { method: "get", path: "/sessions/{id}/invoice", summary: "فاکتور همان روز جلسه: خدمات، هزینه و جمع", tag: "billing", access: "billing.issue" },
  { method: "post", path: "/sessions/{id}/invoice", summary: "صدور فاکتور جلسه پس از پایان آن و ساخت لینک صاحب حیوان", tag: "billing", access: "billing.issue", status: 201 },
  { method: "post", path: "/invoices/{id}/void", summary: "ابطال فاکتور با دلیل", tag: "billing", access: "billing.manage", body: voidInvoiceInput },

  // Data exports (D-11)
  { method: "get", path: "/exports", summary: "خروجی‌های کاربر در مرکز فعال (اعتبار فایل ۲۴ ساعت)", tag: "exports", access: "session" },
  { method: "post", path: "/exports", summary: "ساخت خروجی: patients | episodes | sessions | invoices (report.export) · research (export.research، بی‌نام)", tag: "exports", access: "report.export", body: createExportInput, status: 201 },
  { method: "get", path: "/exports/{id}/download", summary: "دریافت فایل؛ فقط سازنده، با نشست، پیش از انقضا؛ ممیزی می‌شود", tag: "exports", access: "session" },

  // Notifications (in-app)
  { method: "get", path: "/notifications", summary: "اعلان‌های کاربر با تعداد خوانده‌نشده (unread، before، limit)", tag: "notifications", access: "session", query: z.object({ unread: z.boolean().optional(), before: z.string().optional(), limit: z.number().optional() }) },
  { method: "post", path: "/notifications/read", summary: "خوانده‌شدن اعلان‌ها (بدون ids: همه)", tag: "notifications", access: "session", body: markReadInput },

  // Audit
  { method: "get", path: "/audit-logs", summary: "رویدادهای ممیزی سازمان فعال (بدون اسرار)", tag: "audit", access: "audit.read", query: listAuditInput },

  // Files & docs
  { method: "get", path: "/files/{id}", summary: "دریافت فایل خصوصی با لینک امضاشده و زمان‌دار (v, e, d, s)", tag: "files", access: "signed-link" },
  { method: "get", path: "/openapi.json", summary: "همین سند", tag: "meta", access: "public" },
];

const jsonSchema = (s: z.ZodType) => z.toJSONSchema(s, { io: "input", unrepresentable: "any", target: "openapi-3.0" });

const ERROR_ENVELOPE = {
  type: "object",
  required: ["error", "meta"],
  properties: {
    error: {
      type: "object",
      required: ["code", "message"],
      properties: {
        code: { type: "string", enum: ["VALIDATION_ERROR", "UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND", "CONFLICT", "BUSINESS_RULE", "RATE_LIMITED", "INTERNAL"] },
        message: { type: "string", description: "پیام فارسی قابل نمایش به کاربر" },
        details: { description: "برای VALIDATION_ERROR فهرست {field, rule, message}؛ برای بقیه شیء با reason" },
      },
    },
    meta: { type: "object", properties: { requestId: { type: "string" } } },
  },
};

export function buildOpenApiDocument(origin: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  // Held-back APIs (src/shared/config/features.ts) are not described while they answer 404.
  const evaluation = clinicalEvaluationEnabled();
  for (const e of ENDPOINTS) {
    if (!evaluation && EVALUATION_API_PATHS.some((re) => re.test(`/api/v1${e.path}`))) continue;
    const params = [...e.path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } }));
    if (e.query) {
      const q = jsonSchema(e.query) as { properties?: Record<string, unknown>; required?: string[] };
      for (const [name, schema] of Object.entries(q.properties ?? {})) {
        params.push({ name, in: "query", required: q.required?.includes(name) ?? false, schema: schema as { type: string } });
      }
    }
    const requestBody = e.body
      ? { required: true, content: { "application/json": { schema: jsonSchema(e.body) } } }
      : e.multipart
        ? {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  required: ["file"],
                  properties: Object.fromEntries(
                    Object.entries(e.multipart).map(([k, v]) => [k, v === "binary" ? { type: "string", format: "binary" } : { type: "string", description: v }]),
                  ),
                },
              },
            },
          }
        : undefined;
    paths[e.path] ??= {};
    paths[e.path][e.method] = {
      summary: e.summary,
      tags: [e.tag],
      description:
        e.access === "public"
          ? "بدون نشست."
          : e.access === "signed-link"
            ? "مجوز در خود لینک امضاشده است؛ بدون امضای معتبر 404."
            : e.access === "session"
              ? "نیاز به نشست."
              : `نیاز به مجوز \`${e.access}\` در مرکز فعال.`,
      ...(e.access === "public" || e.access === "signed-link" ? { security: [] } : {}),
      ...(params.length ? { parameters: params } : {}),
      ...(requestBody ? { requestBody } : {}),
      responses: {
        [String(e.status ?? 200)]: e.path === "/files/{id}" ? { description: "محتوای فایل" } : { description: "موفق: { data, meta }" },
        default: { description: "خطا", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
      },
    };
  }
  return {
    openapi: "3.0.3",
    info: {
      title: "سامانه فیزیوتراپی حیوانات — API",
      version: "1.0.0",
      description:
        "تاریخ‌ها میلادی ISO (YYYY-MM-DD) هستند؛ تبدیل به شمسی در رابط کاربری انجام می‌شود. مرکز همیشه از نشست خوانده می‌شود، نه از درخواست. رکورد مرکز دیگر همیشه 404 است.",
    },
    servers: [{ url: `${origin}/api/v1` }],
    components: {
      securitySchemes: { session: { type: "apiKey", in: "cookie", name: "wp_session" } },
      schemas: { Error: ERROR_ENVELOPE },
    },
    security: [{ session: [] }],
    paths,
  };
}
