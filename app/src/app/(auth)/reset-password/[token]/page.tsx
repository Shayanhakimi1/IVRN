import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { describeResetLink } from "@/modules/auth/passwords";
import { NoticeBanner } from "@/ui/banners";
import { Loading } from "@/ui/components";
import { ResetPasswordForm } from "./form";

export const metadata: Metadata = { title: "تعیین رمز جدید", robots: { index: false } };

export default function ResetPasswordPage({ params }: PageProps<"/reset-password/[token]">) {
  return (
    <div className="mx-auto max-w-md py-2 lg:py-6">
      <Suspense fallback={<Loading rows={2} />}>
        <Reset params={params} />
      </Suspense>
    </div>
  );
}

async function Reset({ params }: { params: PageProps<"/reset-password/[token]">["params"] }) {
  const { token } = await params;
  // Expiry is checked against the clock of the real request, never at prefetch time.
  await connection();
  const target = await describeResetLink(token);
  if (!target) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold text-ink">لینک معتبر نیست</h1>
        <NoticeBanner tone="warning" title="این لینک منقضی یا استفاده شده است">
          لینک بازنشانی یک‌بار مصرف است و ۲۴ ساعت اعتبار دارد. از مدیر مرکز لینک تازه بخواهید.
        </NoticeBanner>
        <Link href="/login" className="btn btn-secondary">
          بازگشت به ورود
        </Link>
      </div>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-extrabold text-ink">تعیین رمز جدید</h1>
      <p className="mt-1.5 text-ink-muted">
        برای حساب {target.fullName} (<span className="ltr">{target.username}</span>)
      </p>
      <div className="mt-8">
        <ResetPasswordForm token={token} />
      </div>
    </>
  );
}
