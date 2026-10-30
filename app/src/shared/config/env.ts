import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  APP_ORIGIN: z.url().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  /** Absolute session lifetime (docs/p1/05-open-decisions.md D-06). */
  SESSION_ABSOLUTE_HOURS: z.coerce.number().int().positive().default(12),
  /** Inactivity timeout. */
  SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(30),
  /**
   * Secure session cookie. Defaults to true in production (HTTPS is mandatory there);
   * set to "false" only to try a production build locally over plain http.
   */
  SESSION_COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  /** Private directory for uploaded files; must be outside the web root. */
  UPLOAD_DIR: z.string().min(1, "UPLOAD_DIR is required"),
  /** HMAC key for time-limited file links (at least 32 characters). */
  FILE_URL_SECRET: z.string().min(32, "FILE_URL_SECRET must be at least 32 characters"),
  /**
   * ملی پیامک (shared service line patterns). Either the console API key, or the web-service
   * username and password. Without them SMS are logged as skipped, never sent.
   */
  MELIPAYAMAK_API_KEY: z.string().min(1).optional(),
  MELIPAYAMAK_USERNAME: z.string().min(1).optional(),
  MELIPAYAMAK_PASSWORD: z.string().min(1).optional(),
  /** Bearer secret of the internal SMS runner endpoint (called by a systemd timer). */
  SMS_CRON_SECRET: z.string().min(24).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Validated configuration; the app refuses to run with an incomplete environment. */
export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      throw new Error(`Invalid environment configuration: ${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}
