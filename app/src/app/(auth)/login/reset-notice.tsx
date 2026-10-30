"use client";

import { useSearchParams } from "next/navigation";
import { ToastOnMount } from "@/ui/toast";

/** Confirms a completed password reset (the reset page redirects here with ?reset=1). */
export function ResetNotice() {
  const params = useSearchParams();
  if (params.get("reset") !== "1") return null;
  return <ToastOnMount tone="success" title="رمز جدید ذخیره شد." description="با آن وارد شوید." />;
}
