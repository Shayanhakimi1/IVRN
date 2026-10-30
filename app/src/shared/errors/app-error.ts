import type { ZodError } from "zod";

/** Error codes of the API contract (docs/p1/04-api-contract.md §4.1). */
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "BUSINESS_RULE"
  | "RATE_LIMITED"
  | "INTERNAL";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  BUSINESS_RULE: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

const DEFAULT_MESSAGE: Record<ErrorCode, string> = {
  VALIDATION_ERROR: "داده‌های ورودی معتبر نیستند.",
  UNAUTHENTICATED: "لطفاً وارد شوید.",
  FORBIDDEN: "اجازه انجام این کار را ندارید.",
  NOT_FOUND: "مورد درخواستی پیدا نشد.",
  CONFLICT: "این درخواست با وضعیت فعلی داده‌ها تعارض دارد.",
  BUSINESS_RULE: "این عملیات با قواعد سامانه مجاز نیست.",
  RATE_LIMITED: "تعداد تلاش‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.",
  INTERNAL: "خطای داخلی رخ داد.",
};

export type ErrorDetail = { field?: string; rule?: string; reason?: string; [k: string]: unknown };

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: ErrorDetail[] | Record<string, unknown>;

  constructor(code: ErrorCode, message?: string, details?: AppError["details"]) {
    super(message ?? DEFAULT_MESSAGE[code]);
    this.name = "AppError";
    this.code = code;
    this.status = STATUS[code];
    this.details = details;
  }
}

export const isAppError = (e: unknown): e is AppError => e instanceof AppError;

export const errors = {
  validation: (details: ErrorDetail[], message?: string) =>
    new AppError("VALIDATION_ERROR", message, details),
  fromZod: (e: ZodError) =>
    new AppError(
      "VALIDATION_ERROR",
      undefined,
      e.issues.map((i) => ({ field: i.path.join("."), rule: i.code, message: i.message })),
    ),
  unauthenticated: () => new AppError("UNAUTHENTICATED"),
  forbidden: (message?: string) => new AppError("FORBIDDEN", message),
  /** Also used for records of another organization: existence is never disclosed (§9.1). */
  notFound: () => new AppError("NOT_FOUND"),
  conflict: (reason: string, message?: string, extra?: Record<string, unknown>) =>
    new AppError("CONFLICT", message, { reason, ...extra }),
  businessRule: (reason: string, message?: string) =>
    new AppError("BUSINESS_RULE", message, { reason }),
  rateLimited: () => new AppError("RATE_LIMITED"),
};
