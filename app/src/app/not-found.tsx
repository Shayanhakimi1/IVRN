import Link from "next/link";
import { BrandMark, PawTrailIllustration } from "@/ui/illustrations";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-6 text-center">
      <BrandMark className="mb-8 size-10" />
      <PawTrailIllustration className="h-14 w-48" />
      <h1 className="mt-6 text-2xl font-extrabold text-ink">این صفحه پیدا نشد</h1>
      <p className="mt-2 text-ink-muted">ممکن است نشانی اشتباه باشد یا به این پرونده دسترسی نداشته باشید.</p>
      <div className="mt-8 flex gap-3">
        <Link href="/dashboard" className="btn btn-primary">
          رفتن به داشبورد
        </Link>
        <Link href="/" className="btn btn-secondary">
          صفحه اصلی
        </Link>
      </div>
    </main>
  );
}
