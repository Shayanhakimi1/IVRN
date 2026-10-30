import { z } from "zod";
import type { Condition } from "@/shared/db/schema/assessments";

/**
 * The restricted condition language of the form builder (requirements §7.4): plain JSON
 * comparisons on other fields' values. It is interpreted here, never compiled or executed,
 * so a form definition cannot run JavaScript or SQL.
 */

export type AnswerValue = string | number | boolean | string[] | null | undefined;
/** Field key → value; repeated fields give the list of their instance values. */
export type ValueLookup = (fieldKey: string) => AnswerValue | AnswerValue[];

const fieldKey = z.string().regex(/^[a-z][a-z0-9_]{1,62}$/, "کلید فیلد معتبر نیست.");
const scalar = z.union([z.string().max(200), z.number(), z.boolean()]);

export const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.object({ field: fieldKey, op: z.enum(["eq", "neq"]), value: scalar }).strict(),
    z.object({ field: fieldKey, op: z.enum(["in", "not_in"]), value: z.array(z.union([z.string().max(200), z.number()])).min(1).max(50) }).strict(),
    z.object({ field: fieldKey, op: z.enum(["gt", "gte", "lt", "lte"]), value: z.number() }).strict(),
    z.object({ field: fieldKey, op: z.enum(["filled", "empty"]) }).strict(),
    z.object({ all: z.array(conditionSchema).min(1).max(10) }).strict(),
    z.object({ any: z.array(conditionSchema).min(1).max(10) }).strict(),
  ]),
);

const isFilled = (v: AnswerValue) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);

function matchOne(v: AnswerValue, c: Extract<Condition, { field: string }>): boolean {
  switch (c.op) {
    case "filled":
      return isFilled(v);
    case "empty":
      return !isFilled(v);
    case "eq":
      return Array.isArray(v) ? v.includes(String(c.value)) : v === c.value || (v != null && String(v) === String(c.value));
    case "neq":
      return !matchOne(v, { ...c, op: "eq" });
    case "in":
      return Array.isArray(v) ? v.some((x) => c.value.map(String).includes(x)) : v != null && c.value.map(String).includes(String(v));
    case "not_in":
      return !matchOne(v, { ...c, op: "in" });
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
      if (!Number.isFinite(n)) return false;
      return c.op === "gt" ? n > c.value : c.op === "gte" ? n >= c.value : c.op === "lt" ? n < c.value : n <= c.value;
    }
  }
}

/** Evaluates a condition. A repeated field matches when any of its instances matches. */
export function evaluate(cond: Condition, lookup: ValueLookup): boolean {
  if ("all" in cond) return cond.all.every((c) => evaluate(c, lookup));
  if ("any" in cond) return cond.any.some((c) => evaluate(c, lookup));
  const v = lookup(cond.field);
  if (Array.isArray(v) && v.some((x) => Array.isArray(x) || typeof x !== "string")) {
    // A list of instance values (repeated field), not a multi-select value.
    return (v as AnswerValue[]).some((x) => matchOne(x, cond));
  }
  return matchOne(v as AnswerValue, cond);
}

/** Field keys a condition refers to (publish checks that they exist and come first). */
export function referencedKeys(cond: Condition | null | true | undefined): string[] {
  if (!cond || cond === true) return [];
  if ("all" in cond) return cond.all.flatMap(referencedKeys);
  if ("any" in cond) return cond.any.flatMap(referencedKeys);
  return [cond.field];
}
