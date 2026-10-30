import { describe, expect, it } from "vitest";
import { conditionSchema, evaluate, referencedKeys, type AnswerValue } from "./rules";

const values: Record<string, AnswerValue | AnswerValue[]> = {
  species: "dog",
  weight_kg: 24.5,
  pain_present: true,
  symptoms: ["limp", "stiffness"],
  lameness: ["2", "0"], // repeated field: one value per instance
  note: "",
};
const lookup = (k: string) => values[k];

describe("form condition language", () => {
  it("compares scalars, lists and numbers", () => {
    expect(evaluate({ field: "species", op: "eq", value: "dog" }, lookup)).toBe(true);
    expect(evaluate({ field: "species", op: "in", value: ["cat", "other"] }, lookup)).toBe(false);
    expect(evaluate({ field: "weight_kg", op: "gt", value: 20 }, lookup)).toBe(true);
    expect(evaluate({ field: "weight_kg", op: "lte", value: 20 }, lookup)).toBe(false);
    expect(evaluate({ field: "pain_present", op: "eq", value: true }, lookup)).toBe(true);
    expect(evaluate({ field: "symptoms", op: "eq", value: "limp" }, lookup)).toBe(true);
    expect(evaluate({ field: "lameness", op: "eq", value: "2" }, lookup)).toBe(true);
  });

  it("treats empty and missing as not filled, never as zero", () => {
    expect(evaluate({ field: "note", op: "filled" }, lookup)).toBe(false);
    expect(evaluate({ field: "unknown", op: "empty" }, lookup)).toBe(true);
    expect(evaluate({ field: "unknown", op: "lt", value: 1 }, lookup)).toBe(false);
  });

  it("combines with all / any", () => {
    expect(
      evaluate({ all: [{ field: "species", op: "eq", value: "dog" }, { any: [{ field: "weight_kg", op: "gt", value: 30 }, { field: "pain_present", op: "eq", value: true }] }] }, lookup),
    ).toBe(true);
  });

  it("accepts only the declared shapes (no code, no extra keys)", () => {
    expect(conditionSchema.safeParse({ field: "species", op: "eq", value: "dog" }).success).toBe(true);
    expect(conditionSchema.safeParse({ field: "species", op: "eval", value: "process.exit()" }).success).toBe(false);
    expect(conditionSchema.safeParse({ field: "species", op: "eq", value: "dog", script: "x" }).success).toBe(false);
    expect(conditionSchema.safeParse({ field: "Species-1", op: "filled" }).success).toBe(false);
  });

  it("lists the referenced keys", () => {
    expect(referencedKeys({ all: [{ field: "a1", op: "filled" }, { any: [{ field: "b2", op: "eq", value: 1 }] }] })).toEqual(["a1", "b2"]);
    expect(referencedKeys(true)).toEqual([]);
  });
});
