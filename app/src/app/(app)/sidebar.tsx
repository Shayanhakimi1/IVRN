import Link from "next/link";
import { can } from "@/modules/auth/context";
import { getMe } from "@/modules/auth/service";
import { getShellCounts } from "@/modules/dashboard/service";
import { listFacilities } from "@/modules/organizations/service";
import { getReferralAccess } from "@/modules/referrals/service";
import { clinicalEvaluationEnabled } from "@/shared/config/features";
import { getAuthContext } from "@/shared/http/request";
import {
  BellIcon,
  BuildingIcon,
  CalendarIcon,
  CaretDownIcon,
  ClipboardIcon,
  DownloadIcon,
  FolderIcon,
  FormIcon,
  GridIcon,
  HashIcon,
  HistoryIcon,
  ImageIcon,
  InfoIcon,
  KeyIcon,
  ModalityIcon,
  PawIcon,
  PriceIcon,
  ReferralIcon,
  ReportIcon,
  SettingsIcon,
  ShieldIcon,
  TargetIcon,
  TrendIcon,
  UserIcon,
  UsersIcon,
} from "@/ui/icons";
import { BrandMark } from "@/ui/illustrations";
import { label } from "@/ui/labels";
import { switchOrganizationAction } from "../actions/auth";
import { SidebarNav, type NavGroup } from "./sidebar-nav";

const ic = "size-[17px]";

export function SidebarBrand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 border-b border-white/10 px-5 pb-4 pt-5">
      <BrandMark className="size-10 shrink-0" />
      <span className="leading-tight">
        <span className="block text-[15px] font-extrabold text-white">پت فیزیو</span>
        <span className="block text-xs text-navy-300">توان‌بخشی حیوانات خانگی</span>
      </span>
    </Link>
  );
}

/** Sidebar content: active organization card and the permission-filtered navigation. */
export async function Sidebar() {
  const ctx = await getAuthContext();
  if (!ctx) return <SidebarBrand />;
  const [me, counts, facilityRows, referrals] = await Promise.all([
    getMe(ctx),
    getShellCounts(ctx),
    ctx.organizationId ? listFacilities(ctx) : Promise.resolve([]),
    getReferralAccess(ctx),
  ]);
  const activeOrg = me.memberships.find((m) => m.organizationId === ctx.organizationId);
  const others = me.memberships.filter((m) => m.organizationId !== ctx.organizationId && m.status === "approved" && m.organizationApproval === "approved");
  const scope =
    ctx.facilityIds === "all"
      ? "همه شعبه‌ها"
      : facilityRows
          .filter((f) => (ctx.facilityIds as string[]).includes(f.id))
          .map((f) => f.name)
          .join("، ") || "بدون شعبه";

  const has = (p: Parameters<typeof can>[1]) => can(ctx, p);
  // A referring-only clinic sees its referrals, its profile and its users; nothing clinical.
  const referringCenter = has("referral.create") && !has("patient.read");
  // Clinical evaluation is held back for the next release: while off, its sections sit at the
  // bottom of the menu, marked and not linked; when on, each is in its place.
  const evaluation = clinicalEvaluationEnabled();
  const held = {
    assessments: has("episode.read") ? [{ href: "/assessments", text: "ارزیابی‌های بالینی", icon: <ClipboardIcon className={ic} /> }] : [],
    goals: has("episode.read") ? [{ href: "/goals", text: "اهداف درمان", icon: <TargetIcon className={ic} /> }] : [],
    progress: has("episode.read") ? [{ href: "/progress", text: "روند بهبود", icon: <TrendIcon className={ic} /> }] : [],
    forms:
      has("template.manage") || (!evaluation && has("episode.manage"))
        ? [{ href: "/form-templates", text: "فرم‌ساز و نسخه‌ها", icon: <FormIcon className={ic} /> }]
        : [],
    measures: has("template.manage") || has("episode.read") ? [{ href: "/clinical/measures", text: "کاتالوگ معیارها", icon: <HashIcon className={ic} /> }] : [],
  };
  const groups: NavGroup[] = [
    {
      title: "کار بالینی",
      items: [
        {
          href: "/dashboard",
          text: "داشبورد امروز",
          icon: <GridIcon className={ic} />,
        },
        ...(has("patient.read")
          ? [
              {
                href: "/patients",
                text: "پرونده بیماران",
                icon: <PawIcon className={ic} />,
              },
            ]
          : []),
        ...(referrals.canReceive || referrals.canSend
          ? [
              {
                href: "/referrals",
                text: referrals.canReceive ? "ارجاع‌های دریافتی" : "ارجاع‌های من",
                icon: <ReferralIcon className={ic} />,
                count: counts.openReferrals ?? 0,
              },
            ]
          : []),
        ...(has("episode.read")
          ? [
              {
                href: "/episodes",
                text: "دوره‌های درمان",
                icon: <FolderIcon className={ic} />,
              },
            ]
          : []),
        ...(evaluation ? held.assessments : []),
        ...(has("session.schedule") || has("episode.read")
          ? [
              {
                href: "/sessions",
                text: "جلسات درمان",
                icon: <CalendarIcon className={ic} />,
                match: ["/schedule"],
              },
            ]
          : []),
        ...(evaluation ? held.goals : []),
        ...(evaluation ? held.progress : []),
        ...(has("report.view")
          ? [
              {
                href: "/reports",
                text: "گزارش‌ها و تحلیل",
                icon: <ReportIcon className={ic} />,
              },
            ]
          : []),
      ],
    },
    {
      title: "پیکربندی بالینی",
      items: [
        ...(evaluation ? held.forms : []),
        ...(has("episode.read") || has("template.manage")
          ? [
              {
                href: "/clinical/modalities",
                text: "مدالیته‌های درمان",
                icon: <ModalityIcon className={ic} />,
              },
            ]
          : []),
        ...(evaluation ? held.measures : []),
        ...(has("exercise_library.manage") || has("home_exercise.manage")
          ? [
              {
                href: "/clinical/exercises",
                text: "فیلم‌های آموزشی",
                icon: <ImageIcon className={ic} />,
              },
            ]
          : []),
      ],
    },
    {
      title: "مدیریت سازمان",
      items: [
        ...(has("org.manage") && !referringCenter
          ? [
              {
                href: "/settings/facilities",
                text: "سازمان و شعبه‌ها",
                icon: <BuildingIcon className={ic} />,
              },
            ]
          : []),
        ...(has("member.manage")
          ? [
              {
                href: "/settings/members",
                text: "کاربران و عضویت",
                icon: <UsersIcon className={ic} />,
                count: counts.pendingMemberships ?? 0,
              },
            ]
          : []),
        ...(has("billing.manage")
          ? [
              {
                href: "/settings/prices",
                text: "تعرفه خدمات",
                icon: <PriceIcon className={ic} />,
              },
            ]
          : []),
        ...((has("member.manage") || has("org.manage")) && !referringCenter
          ? [
              {
                href: "/settings/roles",
                text: "نقش‌ها و مجوزها",
                icon: <KeyIcon className={ic} />,
              },
            ]
          : []),
        ...(has("audit.read")
          ? [
              {
                href: "/audit",
                text: "ممیزی فعالیت‌ها",
                icon: <HistoryIcon className={ic} />,
              },
            ]
          : []),
        ...(has("report.export") || has("export.research")
          ? [
              {
                href: "/exports",
                text: "خروجی داده‌ها",
                icon: <DownloadIcon className={ic} />,
              },
            ]
          : []),
        ...(has("platform.org.approve")
          ? [
              {
                href: "/admin/organizations",
                text: "تأیید مراکز",
                icon: <ShieldIcon className={ic} />,
              },
            ]
          : []),
        ...(has("platform.account.review")
          ? [
              {
                href: "/admin/accounts",
                text: "حساب‌ها و درمانگران",
                icon: <UsersIcon className={ic} />,
                count: counts.pendingClinicians ?? 0,
              },
            ]
          : []),
        ...(has("platform.exercise.manage")
          ? [
              {
                href: "/admin/exercises",
                text: "فیلم‌های آموزشی مراکز",
                icon: <ImageIcon className={ic} />,
              },
            ]
          : []),
        ...(has("platform.sms.manage")
          ? [
              {
                href: "/admin/sms",
                text: "پیامک‌ها",
                icon: <BellIcon className={ic} />,
              },
            ]
          : []),
      ],
    },
    {
      title: "حساب",
      items: [
        ...(has("org.manage")
          ? [
              {
                href: "/settings/organization",
                text: referringCenter ? "مشخصات مرکز" : "تنظیمات سامانه",
                icon: <SettingsIcon className={ic} />,
              },
            ]
          : []),
        {
          href: "/settings/account",
          text: "حساب کاربری",
          icon: <UserIcon className={ic} />,
        },
        { href: "/help", text: "راهنما", icon: <InfoIcon className={ic} /> },
      ],
    },
    {
      title: "به‌زودی",
      items: evaluation ? [] : [...held.assessments, ...held.goals, ...held.progress, ...held.forms, ...held.measures].map((item) => ({ ...item, soon: true })),
    },
  ].filter((g) => g.items.length > 0);

  return (
    <>
      <SidebarBrand />
      {activeOrg ? (
        <details data-popover className="org-switch group mx-3.5 mt-4 rounded-xl border border-white/12 bg-white/[0.05] text-white">
          <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
            <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-white/10 text-brand-200">
              <BuildingIcon className="size-4" />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13px] font-bold" title={activeOrg.organizationName}>
                {activeOrg.organizationName}
              </span>
              <span className="block truncate text-[11px] text-navy-300">
                {label("role", ctx.roleCode)} · {scope}
              </span>
            </span>
            {others.length ? <CaretDownIcon className="size-4 shrink-0 text-navy-300 transition-transform duration-150 group-open:rotate-180" /> : null}
          </summary>
          {others.length ? (
            <div className="popover-panel origin-top border-t border-white/10 p-1.5">
              <p className="px-2 py-1 text-[11px] text-navy-300">تغییر سازمان فعال</p>
              {others.map((m) => (
                <form key={m.organizationId} action={switchOrganizationAction}>
                  <input type="hidden" name="organizationId" value={m.organizationId} />
                  <button className="w-full rounded-lg px-2 py-1.5 text-start text-[13px] text-navy-200 hover:bg-white/10 hover:text-white">
                    {m.organizationName}
                  </button>
                </form>
              ))}
            </div>
          ) : null}
        </details>
      ) : (
        <p className="mx-3.5 mt-4 rounded-xl border border-white/12 px-3 py-2.5 text-xs text-navy-300">
          {ctx.isPlatformAdmin ? "مدیر سامانه · بدون دسترسی بالینی" : "بدون سازمان فعال"}
        </p>
      )}
      <SidebarNav groups={groups} />
      <p className="mx-3.5 my-4 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-[11px] leading-6 text-navy-300">
        هر مشاهده و تغییر پرونده با کاربر و زمان در ممیزی ثبت می‌شود.
      </p>
    </>
  );
}
