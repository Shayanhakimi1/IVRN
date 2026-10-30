import { toFaDigits } from "@/shared/dates/jalali";

/** 1250000 → «۱٬۲۵۰٬۰۰۰» (Persian digits, Arabic thousands separator). */
export const money = (n: number) => toFaDigits(Math.round(n).toLocaleString("en-US").replace(/,/g, "٬"));

/** Amounts are stored in rial (legacy MedServiceReg); owners often think in toman. */
export const rial = (n: number) => `${money(n)} ریال`;
export const toman = (n: number) => `${money(n / 10)} تومان`;
