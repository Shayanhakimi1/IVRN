import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { getAuthContext } from "@/shared/http/request";
import { SettingsTabs } from "./tabs";

/** Tabs depend on the user's permissions, so they stream in behind a boundary. */
async function Tabs() {
  const ctx = await getAuthContext();
  if (!ctx) return null;
  const referringCenter = can(ctx, "referral.create") && !can(ctx, "patient.read");
  const tabs = [
    { href: "/settings/organization", text: "مشخصات مرکز", show: can(ctx, "org.manage") },
    { href: "/settings/facilities", text: "شعبه‌ها", show: can(ctx, "org.manage") && !referringCenter },
    { href: "/settings/members", text: "اعضا", show: can(ctx, "member.manage") },
    { href: "/settings/prices", text: "تعرفه خدمات", show: can(ctx, "billing.manage") },
    { href: "/settings/sms", text: "پیامک‌ها", show: can(ctx, "org.manage") },
    { href: "/settings/roles", text: "نقش‌ها و مجوزها", show: (can(ctx, "member.manage") || can(ctx, "org.manage")) && !referringCenter },
    { href: "/settings/account", text: "حساب من", show: true },
  ].filter((t) => t.show);
  // A single tab is not navigation.
  if (tabs.length < 2) return null;
  return <SettingsTabs tabs={tabs.map(({ href, text }) => ({ href, text }))} />;
}

export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <div>
      <Suspense fallback={<div className="skeleton mb-6 h-11 w-80 rounded-2xl" />}>
        <Tabs />
      </Suspense>
      {children}
    </div>
  );
}
