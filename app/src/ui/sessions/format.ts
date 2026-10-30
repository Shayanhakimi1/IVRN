import { toFaDigits } from "@/shared/dates/jalali";
import type { ModalityParameter } from "@/shared/db/schema/sessions";
import { label } from "../labels";
import { money } from "../money";

/** «۸ از ۱۲»: sessions done out of the booked plan (cancelled and no-show appointments are not in it). */
export const sessionCount = (done: number, planned: number) => `${toFaDigits(done)} از ${toFaDigits(planned)}`;

/** "شدت: 1.5 W/cm² · مدت: 8 دقیقه" from recorded technical parameters. */
export function formatParameters(schema: ModalityParameter[], values: Record<string, string | number>) {
  return schema
    .filter((p) => values[p.key] !== undefined)
    .map((p) => {
      const v = values[p.key];
      const shown = p.type === "option" ? (p.options?.find((o) => o.value === String(v))?.labelFa ?? String(v)) : `${toFaDigits(v)}${p.unit ? ` ${p.unit}` : ""}`;
      return `${p.labelFa}: ${shown}`;
    })
    .join(" · ");
}

/** The legacy MedServiceReg fields of one service row, as one line. */
export function formatServiceRow(row: { regionCode: string | null; progressRating: string | null; exerciseMinutes: number | null; feeAmount: number | null }) {
  return [
    row.regionCode ? `عضو هدف: ${label("targetBody", row.regionCode)}` : null,
    row.progressRating ? `ارزیابی پیشرفت: ${label("progress", row.progressRating)}` : null,
    row.exerciseMinutes != null ? `زمان تمرین: ${toFaDigits(row.exerciseMinutes)} دقیقه` : null,
    row.feeAmount != null ? `هزینه: ${money(row.feeAmount)} ریال` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
