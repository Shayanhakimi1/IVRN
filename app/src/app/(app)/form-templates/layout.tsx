import type { ReactNode } from "react";
import { clinicalEvaluationEnabled } from "@/shared/config/features";
import { NextReleasePage } from "@/ui/next-release";

/** Clinical evaluation is held back for the next release (src/shared/config/features.ts). */
export default function HeldBackLayout({ children }: { children: ReactNode }) {
  return clinicalEvaluationEnabled() ? children : <NextReleasePage />;
}
