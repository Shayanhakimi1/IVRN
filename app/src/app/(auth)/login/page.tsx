import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { ResetNotice } from "./reset-notice";

export const metadata: Metadata = { title: "ورود" };

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md py-2 lg:py-6">
      <p className="eyebrow">ورود کاربران مجاز</p>
      <h1 className="mt-1 text-[1.6rem] font-extrabold text-ink">خوش آمدید</h1>
      <p className="mt-1 text-sm text-ink-muted">برای ادامه، نام کاربری و رمز عبور خود را وارد کنید.</p>
      <div className="mt-7">
        <Suspense fallback={null}>
          <ResetNotice />
        </Suspense>
        <LoginForm />
      </div>
      <p className="mt-6 rounded-xl border border-line-soft bg-surface px-4 py-3 text-xs leading-6 text-ink-muted">
        رمز را فراموش کرده‌اید؟ مدیر مرکز می‌تواند برایتان لینک بازنشانی بسازد.
        <br />
        حساب ندارید؟{" "}
        <Link href="/register" className="font-semibold text-brand-600 hover:underline">
          ثبت مرکز یا درمانگر
        </Link>
      </p>
    </div>
  );
}
