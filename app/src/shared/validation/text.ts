import { z } from "zod";
import { errors } from "@/shared/errors/app-error";
import "./locale";

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Converts Persian/Arabic-Indic digits to ASCII digits. */
export function toLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (d) => {
    const p = PERSIAN_DIGITS.indexOf(d);
    return String(p >= 0 ? p : ARABIC_DIGITS.indexOf(d));
  });
}

/**
 * Normalizes Persian text: Arabic Yeh/Kaf to Persian forms (the legacy app did the same),
 * removes zero-width noise at the ends and collapses whitespace.
 */
export function normalizeFa(value: string): string {
  return value
    .replace(/ي/g, "ی")
    .replace(/ى/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\s+/g, " ")
    .trim();
}

/** Required single-line text (normalized). */
export const faText = (max = 200) =>
  z
    .string()
    .transform(normalizeFa)
    .pipe(z.string().min(1, "این فیلد الزامی است.").max(max));

/** Optional text: empty strings become null. */
export const optionalFaText = (max = 2000) =>
  z
    .string()
    .nullish()
    .transform((v) => (v == null ? null : normalizeFa(v)))
    .transform((v) => (v === "" ? null : v))
    .pipe(z.string().max(max).nullable());

/** Optional multi-line text: keeps line breaks, trims, empty → null. */
export const optionalLongText = (max = 10000) =>
  z
    .string()
    .nullish()
    .transform((v) => (v == null ? null : v.replace(/ي/g, "ی").replace(/ك/g, "ک").trim()))
    .transform((v) => (v === "" ? null : v))
    .pipe(z.string().max(max).nullable());

/** Iranian mobile number, accepted with Persian digits / +98 prefix, stored as 09xxxxxxxxx. */
export const mobile = () =>
  z
    .string()
    .transform((v) => toLatinDigits(v).replace(/[\s-]/g, ""))
    .transform((v) => (v.startsWith("+98") ? `0${v.slice(3)}` : v.startsWith("98") && v.length === 12 ? `0${v.slice(2)}` : v))
    .pipe(z.string().regex(/^09\d{9}$/, "شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود."));

export const optionalMobile = () =>
  z
    .string()
    .nullish()
    .transform((v) => (v == null || v.trim() === "" ? null : v))
    .pipe(mobile().nullable());

/** Gregorian calendar date as YYYY-MM-DD (API contract; Jalali conversion happens in the UI). */
export const isoDate = () =>
  z
    .string()
    .transform(toLatinDigits)
    .pipe(z.iso.date("تاریخ معتبر نیست."));

export const optionalIsoDate = () =>
  z
    .string()
    .nullish()
    .transform((v) => (v == null || v.trim() === "" ? null : v))
    .pipe(isoDate().nullable());

export const username = () =>
  z
    .string()
    .transform((v) => toLatinDigits(v).trim().toLowerCase())
    .pipe(
      z
        .string()
        .min(4, "نام کاربری حداقل ۴ کاراکتر است.")
        .max(50)
        .regex(/^[a-z0-9._-]+$/, "نام کاربری فقط می‌تواند شامل حروف انگلیسی، عدد و . _ - باشد."),
    );

export const optionalEmail = () =>
  z
    .string()
    .nullish()
    .transform((v) => (v == null || v.trim() === "" ? null : v.trim().toLowerCase()))
    .pipe(z.email("ایمیل معتبر نیست.").nullable());

/** Parses input with a schema and throws the API validation error on failure. */
export function parseInput<T extends z.ZodType>(schema: T, raw: unknown): z.output<T> {
  const r = schema.safeParse(raw);
  if (!r.success) throw errors.fromZod(r.error);
  return r.data;
}

/** Optional choice from a code list; an empty select ("") means "not chosen". */
export const optionalEnum = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (v === "" ? null : v), z.enum(values).nullish());

/** Boolean from JSON or a form ("on", "true", "1" → true; "false", "0", "" → false). */
export const formBoolean = () =>
  z.preprocess((v) => {
    if (v === true || v === "on" || v === "true" || v === "1") return true;
    if (v === false || v === "false" || v === "0" || v === "") return false;
    return v;
  }, z.boolean());
