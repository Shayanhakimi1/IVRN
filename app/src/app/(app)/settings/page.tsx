import { redirect } from "next/navigation";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { requireUser } from "@/shared/http/guard";
import { Loading } from "@/ui/components";

async function FirstTab() {
  const ctx = await requireUser();
  redirect(can(ctx, "org.manage") ? "/settings/organization" : can(ctx, "member.manage") ? "/settings/members" : "/settings/account");
  return null;
}

export default function SettingsIndex() {
  return (
    <Suspense fallback={<Loading />}>
      <FirstTab />
    </Suspense>
  );
}
