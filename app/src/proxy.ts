import { NextResponse, type NextRequest } from "next/server";
import { clinicalEvaluationEnabled, EVALUATION_API_PATHS, NEXT_RELEASE_TEXT } from "@/shared/config/features";

/**
 * Holds back the APIs of features scheduled for a later release (src/shared/config/features.ts):
 * they answer 404 FEATURE_NOT_AVAILABLE. Their pages show «در به‌روزرسانی بعدی» through each
 * section's layout, and their permissions are withdrawn, so Server Actions are refused too.
 */
export function proxy(request: NextRequest) {
  if (clinicalEvaluationEnabled()) return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (EVALUATION_API_PATHS.some((re) => re.test(path))) {
    return NextResponse.json({ error: { code: "FEATURE_NOT_AVAILABLE", message: NEXT_RELEASE_TEXT } }, { status: 404, headers: { "cache-control": "no-store" } });
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/v1/assessments/:path*",
    "/api/v1/episodes/:id/assessments/:path*",
    "/api/v1/episodes/:id/goals/:path*",
    "/api/v1/goals/:path*",
    "/api/v1/form-templates/:path*",
    "/api/v1/form-template-versions/:path*",
    "/api/v1/measure-definitions/:path*",
  ],
};
