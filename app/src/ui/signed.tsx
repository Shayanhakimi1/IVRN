/**
 * A signed change («+۲۴»، «−۱٫۶») in Persian digits. In right-to-left text a bare «+۲۴» shows its
 * sign on the right of the number; the number is isolated left-to-right so the sign stays on the
 * left, as in a written change.
 */
export function Signed({ value, decimals = 2, className }: { value: number; decimals?: number; className?: string }) {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return (
    <span dir="ltr" className={`inline-block ${className ?? ""}`}>
      {sign}
      {Math.abs(value).toLocaleString("fa-IR", { maximumFractionDigits: Math.max(0, decimals) })}
    </span>
  );
}
