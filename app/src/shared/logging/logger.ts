import pino from "pino";

/**
 * Structured JSON logger. Secrets and personal data are redacted (requirements §11.3):
 * passwords, tokens, cookies and phone numbers never reach the logs.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: "webphysio" },
  redact: {
    paths: [
      "password",
      "*.password",
      "passwordHash",
      "*.passwordHash",
      "token",
      "*.token",
      "tokenHash",
      "*.tokenHash",
      "mobile",
      "*.mobile",
      "phone",
      "*.phone",
      "nationalId",
      "*.nationalId",
      "headers.cookie",
      "req.headers.cookie",
    ],
    censor: "[redacted]",
  },
});
