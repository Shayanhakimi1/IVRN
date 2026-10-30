import "server-only";
import { env } from "@/shared/config/env";

// ملی پیامک, shared service line («خط خدماتی اشتراکی»): every message is an approved pattern
// (bodyId) plus its variables. Two ways in: the console API key, or the REST web service with
// the panel's username and password. Responses are mapped to Persian errors for the admin.

export type SendResult = { ok: true; providerId: string } | { ok: false; error: string; retry: boolean };

const TIMEOUT_MS = 20_000;

/** Error codes of BaseServiceNumber / the console shared API. */
const CODES: Record<string, { text: string; retry: boolean }> = {
  "-10": { text: "متغیرها نباید لینک داشته باشند.", retry: false },
  "-7": { text: "خطا در شماره‌ی فرستنده؛ با پشتیبانی ملی پیامک تماس بگیرید.", retry: false },
  "-6": { text: "خطای داخلی سرویس پیامک.", retry: true },
  "-5": { text: "متن ارسالی با متغیرهای الگو هم‌خوان نیست.", retry: false },
  "-4": { text: "کد الگو نادرست است یا الگو هنوز تأیید نشده.", retry: false },
  "-3": { text: "خط ارسال‌کننده در سامانه تعریف نشده.", retry: false },
  "-2": { text: "تعداد شماره‌ها بیش از حد مجاز است.", retry: false },
  "-1": { text: "دسترسی به این سرویس فعال نیست.", retry: false },
  "0": { text: "نام کاربری یا رمز عبور سرویس پیامک نادرست است.", retry: false },
  "2": { text: "اعتبار حساب پیامک کافی نیست.", retry: true },
  "3": { text: "محدودیت ارسال روزانه.", retry: true },
  "4": { text: "محدودیت حجم ارسال.", retry: true },
  "6": { text: "سرویس پیامک در حال به‌روزرسانی است.", retry: true },
  "7": { text: "متن پیامک شامل کلمه‌ی فیلترشده است.", retry: false },
  "10": { text: "حساب کاربری پیامک فعال نیست.", retry: false },
  "11": { text: "پیامک ارسال نشد.", retry: true },
  "12": { text: "مدارک حساب کاربری پیامک کامل نیست.", retry: false },
  "35": { text: "شماره‌ی گیرنده در فهرست سیاه مخابرات است.", retry: false },
};

export function smsProvider(): { configured: boolean; mode: "api_key" | "rest" | null } {
  const e = env();
  if (e.MELIPAYAMAK_API_KEY) return { configured: true, mode: "api_key" };
  if (e.MELIPAYAMAK_USERNAME && e.MELIPAYAMAK_PASSWORD) return { configured: true, mode: "rest" };
  return { configured: false, mode: null };
}

/** The variables are joined with «;» by the REST service, so they must not contain it. */
const cleanArg = (a: string) => a.replace(/[;\r\n]+/g, " ").trim() || "-";

function fromCode(value: string | number | null | undefined): SendResult {
  const v = String(value ?? "").trim();
  // A delivery id (recId) is a long number; error codes are short.
  if (/^\d{5,}$/.test(v)) return { ok: true, providerId: v };
  const known = CODES[v];
  return { ok: false, error: known?.text ?? `خطای ناشناخته‌ی سرویس پیامک (${v || "بدون پاسخ"}).`, retry: known?.retry ?? true };
}

async function post(url: string, init: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function sendPattern(to: string, bodyId: number, args: string[]): Promise<SendResult> {
  const e = env();
  const vars = args.map(cleanArg);
  try {
    if (e.MELIPAYAMAK_API_KEY) {
      const r = (await post(`https://console.melipayamak.com/api/send/shared/${encodeURIComponent(e.MELIPAYAMAK_API_KEY)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bodyId, to, args: vars }),
      })) as { recId?: number | string; status?: string };
      const result = fromCode(r?.recId);
      return result.ok || !r?.status ? result : { ...result, error: `${result.error} (${r.status})` };
    }
    if (e.MELIPAYAMAK_USERNAME && e.MELIPAYAMAK_PASSWORD) {
      const r = (await post("https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ username: e.MELIPAYAMAK_USERNAME, password: e.MELIPAYAMAK_PASSWORD, text: vars.join(";"), to, bodyId: String(bodyId) }),
      })) as { Value?: string; RetStatus?: number; StrRetStatus?: string };
      return fromCode(r?.Value);
    }
    return { ok: false, error: "سرویس پیامک تنظیم نشده است.", retry: false };
  } catch (err) {
    return { ok: false, error: `ارتباط با سرویس پیامک برقرار نشد (${err instanceof Error ? err.message : "خطا"}).`, retry: true };
  }
}

/** Remaining credit (rials or SMS count, as the panel reports it); null when unavailable. */
export async function getCredit(): Promise<string | null> {
  const e = env();
  try {
    if (e.MELIPAYAMAK_API_KEY) {
      const r = (await post(`https://console.melipayamak.com/api/receive/credit/${encodeURIComponent(e.MELIPAYAMAK_API_KEY)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      })) as { amount?: number | string };
      return r?.amount != null ? String(r.amount) : null;
    }
    if (e.MELIPAYAMAK_USERNAME && e.MELIPAYAMAK_PASSWORD) {
      const r = (await post("https://rest.payamak-panel.com/api/SendSMS/GetCredit", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ username: e.MELIPAYAMAK_USERNAME, password: e.MELIPAYAMAK_PASSWORD }),
      })) as { Value?: string; RetStatus?: number };
      return r?.RetStatus === 1 && r.Value != null ? String(r.Value) : null;
    }
  } catch {
    return null;
  }
  return null;
}
