import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { can } from "@/modules/auth/context";
import { getMe } from "@/modules/auth/service";
import { getActivityTrend, getDashboardStats } from "@/modules/dashboard/service";
import { listEpisodes } from "@/modules/episodes/service";
import { listSessions } from "@/modules/sessions/service";
import { canAddOwnCenter, getOrganizationDirectory } from "@/modules/organizations/service";
import { listFollowUps } from "@/modules/progress/service";
import { countOpenReferrals, listReferrals } from "@/modules/referrals/service";
import { formatDateTimeFa, formatJalali, todayIso, toFaDigits } from "@/shared/dates/jalali";
import { requireUser } from "@/shared/http/guard";
import { addDaysIso } from "@/shared/dates/zoned";
import { NoticeBanner, PromoBanner } from "@/ui/banners";
import { ButtonLink, Card, EmptyState, KpiCard, Loading, PageHeader, PetAvatar, StatusBadge, Table, Td, Tr } from "@/ui/components";
import { AlertIcon, CalendarIcon, CheckCircleIcon, ClockIcon, FolderIcon, PawIcon, PlusIcon, ReferralIcon, UsersIcon } from "@/ui/icons";
import { OwnCenterForm } from "@/ui/centers/center-choice";
import { ClinicIllustration } from "@/ui/illustrations";
import { label } from "@/ui/labels";
import { FollowUpList } from "@/ui/progress/follow-ups";
import { REFERRAL_TONE } from "@/ui/referrals/tone";
import { switchOrganizationAction } from "../../actions/auth";
import { ActivityChart } from "./activity-chart";
import { MembershipRequestForm } from "./membership-request-form";
import { clinicalEvaluationEnabled } from "@/shared/config/features";

export const metadata: Metadata = { title: "داشبورد" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Dashboard />
    </Suspense>
  );
}

const WEEKDAYS = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];

function greetingFor(hour: number) {
  if (hour < 11) return "صبح بخیر";
  if (hour < 16) return "روز بخیر";
  return "عصر بخیر";
}

function tehranNow() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tehran",
    hour: "numeric",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 12);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.find((p) => p.type === "weekday")?.value ?? "Sat");
  return { hour, weekday: WEEKDAYS[wd] ?? "" };
}

const fa = (n: number | null) => (n == null ? "—" : toFaDigits(n));

async function Dashboard() {
  const ctx = await requireUser();
  const [me, stats] = await Promise.all([getMe(ctx), getDashboardStats(ctx)]);
  const { hour, weekday } = tehranNow();
  const name = me.user?.fullName ?? "";
  const today = `${weekday} ${formatJalali(todayIso())}`;

  // ---- No usable organization yet: explain where the account stands -------------------
  if (!ctx.organizationId) {
    // A therapist who signed up works once the platform admin approves the account.
    const account = me.clinicianApproval?.approvalStatus ?? "approved";
    const ready = me.memberships.filter((m) => m.status === "active" && m.organizationApproval === "approved");
    const usable = account === "approved" ? ready : [];
    const pendingOwnOrg = me.memberships.find((m) => m.roleCode === "org_admin" && m.organizationApproval === "pending");
    const pendingMembership = me.memberships.find((m) => m.status === "pending");
    const choosing = !ctx.isPlatformAdmin && account !== "rejected" && account !== "suspended" && ready.length === 0 && !pendingOwnOrg;
    const [directory, ownCenter] = choosing ? await Promise.all([getOrganizationDirectory(), canAddOwnCenter(ctx)]) : [[], false];

    return (
      <div className="space-y-6">
        <PageHeader
          title={`${greetingFor(hour)}، ${name}`}
          description={`${today} · ${ctx.isPlatformAdmin ? "مدیریت سامانه: بررسی و تأیید مراکز و درمانگران" : "حساب شما ساخته شده است"}`}
          actions={
            ctx.isPlatformAdmin ? (
              <>
                <ButtonLink href="/admin/accounts" variant="secondary">
                  حساب‌ها و درمانگران
                </ButtonLink>
                <ButtonLink href="/admin/organizations">بررسی مراکز</ButtonLink>
              </>
            ) : null
          }
        />
        {ctx.isPlatformAdmin ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <KpiCard
              label="مراکز در انتظار تأیید"
              value={stats.pendingOrganizations}
              icon={<ClockIcon className="size-4.5" />}
              tone="amber"
              href="/admin/organizations"
            />
            <KpiCard
              label="درمانگران در انتظار تأیید"
              value={stats.pendingClinicians}
              icon={<UsersIcon className="size-4.5" />}
              tone="amber"
              href="/admin/accounts"
            />
          </div>
        ) : null}

        {ctx.isPlatformAdmin && stats.pendingClinicians ? (
          <NoticeBanner
            tone="waiting"
            title={`${fa(stats.pendingClinicians)} درمانگر منتظر تأیید است`}
            action={{ href: "/admin/accounts", label: "بررسی" }}
          >
            مدارک و مشخصات را ببینید. تا تأیید نشوند، به هیچ مرکزی دسترسی ندارند.
          </NoticeBanner>
        ) : null}

        {account === "pending" ? (
          <NoticeBanner tone="waiting" title="حساب درمانگری شما در انتظار تأیید مدیر سامانه است">
            مشخصات و مدارک شما برای مدیر پت فیزیو فرستاده شد. پس از تأیید، کار در مرکزتان شروع می‌شود و از طریق اعلان خبردار می‌شوید. اگر
            مدرکی بارگذاری نکرده‌اید، از «حساب کاربری» اضافه کنید تا بررسی زودتر انجام شود.
          </NoticeBanner>
        ) : null}

        {account === "rejected" || account === "suspended" ? (
          <NoticeBanner tone="warning" title={account === "rejected" ? "درخواست ثبت‌نام شما رد شد" : "حساب درمانگری شما تعلیق شده است"}>
            {me.clinicianApproval?.approvalNote ? `دلیل: ${me.clinicianApproval.approvalNote}. ` : ""}
            برای پیگیری با مدیر سامانه تماس بگیرید.
          </NoticeBanner>
        ) : null}

        {ctx.isPlatformAdmin && stats.pendingOrganizations ? (
          <NoticeBanner
            tone="waiting"
            title={`${fa(stats.pendingOrganizations)} مرکز منتظر تأیید است`}
            action={{ href: "/admin/organizations", label: "بررسی" }}
          >
            تا تأیید نشوند، کاربران آن مراکز به پرونده‌ها دسترسی ندارند.
          </NoticeBanner>
        ) : null}

        {pendingOwnOrg ? (
          <NoticeBanner tone="waiting" title={`«${pendingOwnOrg.organizationName}» در انتظار تأیید است`}>
            ثبت مرکز انجام شد. پس از تأیید مدیر سامانه، پذیرش بیمار و ثبت دوره درمان فعال می‌شود.
          </NoticeBanner>
        ) : null}

        {pendingMembership && !pendingOwnOrg ? (
          <NoticeBanner tone="waiting" title={`درخواست عضویت در «${pendingMembership.organizationName}» ارسال شد`}>
            پس از تأیید مدیر مرکز، با همین حساب به پرونده‌های آن مرکز دسترسی پیدا می‌کنید.
          </NoticeBanner>
        ) : null}

        {usable.length > 0 ? (
          <Card title="انتخاب مرکز" description={usable.length > 1 ? "در کدام مرکز کار می‌کنید؟" : "برای شروع کار وارد مرکز شوید."}>
            <div className="flex flex-wrap gap-2">
              {usable.map((m) => (
                <form key={m.organizationId} action={switchOrganizationAction}>
                  <input type="hidden" name="organizationId" value={m.organizationId} />
                  <button className="btn btn-secondary">{m.organizationName}</button>
                </form>
              ))}
            </div>
          </Card>
        ) : null}

        {me.memberships.length > 0 ? (
          <Card title="عضویت‌های شما">
            <Table head={["مرکز", "نقش", "عضویت", "وضعیت مرکز"]}>
              {me.memberships.map((m) => (
                <Tr key={m.membershipId}>
                  <Td className="font-medium">{m.organizationName}</Td>
                  <Td>{label("role", m.roleCode)}</Td>
                  <Td>
                    <StatusBadge tone={m.status === "active" ? "green" : m.status === "pending" ? "amber" : "red"} live={m.status === "pending"}>
                      {label("membershipStatus", m.status)}
                    </StatusBadge>
                  </Td>
                  <Td>
                    <StatusBadge tone={m.organizationApproval === "approved" ? "green" : "amber"} live={m.organizationApproval === "pending"}>
                      {label("approval", m.organizationApproval)}
                    </StatusBadge>
                  </Td>
                </Tr>
              ))}
            </Table>
          </Card>
        ) : null}

        {directory.length > 0 || ownCenter ? (
          <PromoBanner tone="plain" title="مرکز محل کار" illustration={<ClinicIllustration className="w-full" />}>
            {directory.length > 0 ? (
              <>
                مرکزی را که در آن کار می‌کنید انتخاب کنید تا درخواست شما برای مدیرش فرستاده شود.
                <div className="mt-4">
                  <MembershipRequestForm
                    centers={directory.map((c) => ({
                      value: c.id,
                      label: c.city ? `${c.name} (${c.city})` : c.name,
                    }))}
                  />
                </div>
              </>
            ) : null}
            {ownCenter ? (
              <div className={directory.length > 0 ? "mt-6 border-t border-line-soft pt-5" : ""}>
                <h3 className="mb-3 font-bold text-ink">مرکز شما در فهرست نیست؟</h3>
                <OwnCenterForm />
              </div>
            ) : null}
          </PromoBanner>
        ) : null}
      </div>
    );
  }

  // ---- Referrer (surgery department, or a referring-only clinic): only their referrals ---
  if (ctx.roleCode === "referrer" || (can(ctx, "referral.create") && !can(ctx, "patient.read"))) {
    const sent = await listReferrals(ctx, { box: "sent" });
    const by = (st: string) => sent.filter((r) => r.status === st).length;
    return (
      <div className="space-y-5">
        <PageHeader
          title={`${greetingFor(hour)}، ${name}`}
          description={`${today} · ارجاع بیمار برای فیزیوتراپی`}
          actions={
            <ButtonLink href="/referrals/new" icon={<PlusIcon className="size-4" />}>
              ارجاع جدید
            </ButtonLink>
          }
        />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
          <KpiCard
            label="در انتظار بررسی"
            value={by("submitted")}
            hint="هنوز فیزیوتراپیست تصمیم نگرفته"
            icon={<ClockIcon className="size-4.5" />}
            tone="amber"
            href="/referrals?status=submitted"
          />
          <KpiCard
            label="پذیرفته‌شده"
            value={by("accepted")}
            hint="بیمار در فیزیوتراپی پذیرش شد"
            icon={<CheckCircleIcon className="size-4.5" />}
            href="/referrals?status=accepted"
          />
          <KpiCard
            label="همه‌ی ارجاع‌ها"
            value={sent.length}
            hint="ارجاع‌هایی که فرستاده‌اید"
            icon={<ReferralIcon className="size-4.5" />}
            tone="blue"
            href="/referrals"
          />
        </div>
        {by("declined") ? (
          <NoticeBanner tone="warning" title={`${fa(by("declined"))} ارجاع رد شده است`} action={{ href: "/referrals?status=declined", label: "دیدن دلیل" }}>
            دلیل رد را ببینید و در صورت نیاز به مرکز دیگری ارجاع دهید.
          </NoticeBanner>
        ) : null}
        <Card title="آخرین ارجاع‌ها">
          {sent.length === 0 ? (
            <EmptyState title="هنوز ارجاعی نفرستاده‌اید" action={<ButtonLink href="/referrals/new">ثبت اولین ارجاع</ButtonLink>}>
              اطلاعات پذیرش، شرح جراحی و تصاویر رادیوگرافی، سونو یا اکو را بفرستید تا فیزیوتراپیست بیمار را بپذیرد.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line-soft">
              {sent.slice(0, 8).map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                  <PetAvatar species={r.species} />
                  <Link href={`/referrals/${r.id}`} className="font-bold text-ink hover:text-brand-600">
                    {r.petName}
                  </Link>
                  <span className="min-w-0 max-w-64 truncate text-sm text-ink-muted">{r.diagnosis}</span>
                  <span className="text-sm text-ink-muted">{r.targetName}</span>
                  <span className="num text-sm text-ink-faint">{formatDateTimeFa(r.submittedAt)}</span>
                  <span className="ms-auto">
                    <StatusBadge tone={REFERRAL_TONE[r.status as keyof typeof REFERRAL_TONE] ?? "neutral"} live={r.status === "submitted"}>
                      {label("referralStatus", r.status)}
                    </StatusBadge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    );
  }

  // ---- Working dashboard ---------------------------------------------------------------
  const canSeeEpisodes = can(ctx, "episode.read");
  const isTherapist = ctx.roleCode === "clinician" || ctx.roleCode === "assistant";
  const canSeeSchedule = can(ctx, "session.schedule") || canSeeEpisodes;
  const todayDate = todayIso();
  const mine = isTherapist ? ctx.userId : undefined;
  const [active, todays, activity, openReferrals, followUps] = await Promise.all([
    canSeeEpisodes ? listEpisodes(ctx, { status: "active", limit: 8 }) : null,
    canSeeSchedule ? listSessions(ctx, { date: todayDate, therapistId: mine }) : null,
    // About six months: the longest period of the activity chart.
    canSeeSchedule
      ? getActivityTrend(ctx, {
          from: addDaysIso(todayDate, -190),
          therapistId: mine,
        })
      : null,
    countOpenReferrals(ctx),
    canSeeEpisodes && clinicalEvaluationEnabled() ? listFollowUps(ctx, { mine: isTherapist, horizonDays: 3, limit: 5 }) : null,
  ]);
  const ownCenter = await canAddOwnCenter(ctx);
  const todaysSessions = (todays?.sessions ?? []).filter((x) => x.status !== "cancelled");
  const nowTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: todays?.timeZone ?? "Asia/Tehran",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
  const awaitingRecord = todaysSessions.filter((x) => x.status === "scheduled" && x.localEnd <= nowTime);

  const showFollowUps = !!followUps && followUps.total > 0;
  const todaysCard = todays ? (
    <Card title={isTherapist ? "جلسات امروز من" : "جلسات برنامه‌ریزی‌شده امروز"} description={today}>
      {todaysSessions.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-muted">امروز جلسه‌ای ثبت نشده است.</p>
      ) : (
        <ul className="divide-y divide-line-soft">
          {todaysSessions.slice(0, 6).map((x) => (
            <li key={x.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
              <span className="num ltr rounded-lg bg-surface py-1.5 text-center text-xs font-bold text-ink-soft">{toFaDigits(x.localStart)}</span>
              <span className="flex min-w-0 items-center gap-2.5">
                <PetAvatar species={x.speciesCode} />
                <span className="min-w-0">
                  {canSeeEpisodes ? (
                    <Link href={`/sessions/${x.id}`} title={x.patientName} className="block truncate text-sm font-bold text-ink hover:text-brand-600">
                      {x.patientName} <span className="ltr num text-xs font-normal text-ink-faint">{x.patientCode}</span>
                    </Link>
                  ) : (
                    <span className="block truncate text-sm font-bold text-ink">{x.patientName}</span>
                  )}
                  <span className="block truncate text-xs text-ink-muted" title={x.therapistName}>
                    {label("track", x.primaryTrack)} · {x.therapistName}
                  </span>
                </span>
              </span>
              {x.status === "scheduled" && x.localEnd <= nowTime ? (
                <StatusBadge tone="amber">نیازمند ثبت</StatusBadge>
              ) : (
                <StatusBadge tone={x.status === "completed" ? "green" : x.status === "no_show" ? "red" : "blue"}>
                  {label("sessionStatus", x.status)}
                </StatusBadge>
              )}
            </li>
          ))}
        </ul>
      )}
      <Link href="/sessions" className="btn btn-secondary mt-3 w-full">
        مشاهده همه جلسات
      </Link>
    </Card>
  ) : null;

  const roleName = label("role", ctx.roleCode);
  return (
    <div className="space-y-5">
      <PageHeader
        title="داشبورد امروز"
        description={`${greetingFor(hour)}، ${name} · ${today}`}
        actions={
          <>
            {can(ctx, "patient.write") ? (
              <ButtonLink href="/patients/new" icon={<PlusIcon className="size-4" />}>
                پرونده جدید
              </ButtonLink>
            ) : null}
            {canSeeSchedule ? (
              <ButtonLink href="/sessions" variant="secondary" icon={<CalendarIcon className="size-4" />}>
                جلسات و نوبت‌ها
              </ButtonLink>
            ) : null}
            {ownCenter ? (
              <ButtonLink href="/centers/new" variant="secondary" icon={<PlusIcon className="size-4" />}>
                افزودن مرکز
              </ButtonLink>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          label="بیماران دارای درمان فعال"
          value={stats.activeEpisodes}
          hint="دوره‌های درمان با وضعیت فعال"
          icon={<PawIcon className="size-4.5" />}
          href={canSeeEpisodes ? "/episodes?status=active" : undefined}
        />
        <KpiCard
          label={isTherapist ? "جلسات امروز من" : "جلسات امروز"}
          value={todays ? todaysSessions.length : null}
          hint={awaitingRecord.length ? `${fa(awaitingRecord.length)} جلسه‌ی گذشته در انتظار ثبت` : "جلسه‌ی ثبت‌نشده‌ای از امروز نمانده"}
          icon={<CalendarIcon className="size-4.5" />}
          tone="blue"
          href={canSeeSchedule ? "/sessions" : undefined}
        />
        <KpiCard
          label="دوره‌های متوقف موقت"
          value={stats.pausedEpisodes}
          hint="نیازمند بررسی تیم درمان"
          icon={<ClockIcon className="size-4.5" />}
          tone="amber"
          href={canSeeEpisodes ? "/episodes?status=paused" : undefined}
        />
        <KpiCard
          label="پرونده‌های ثبت‌شده"
          value={stats.patients}
          hint="پرونده‌های پایدار بایگانی‌نشده"
          icon={<FolderIcon className="size-4.5" />}
          tone="purple"
          href={can(ctx, "patient.read") ? "/patients" : undefined}
        />
      </div>

      {openReferrals ? (
        <NoticeBanner
          tone="waiting"
          title={`${fa(openReferrals)} ارجاع برای فیزیوتراپی در انتظار بررسی است`}
          action={{
            href: "/referrals?status=submitted",
            label: "بررسی ارجاع‌ها",
          }}
        >
          با پذیرش هر ارجاع، پرونده و دوره‌ی درمان با اطلاعات و تصاویر ارسالی ساخته می‌شود.
        </NoticeBanner>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.75fr)]">
        {activity ? <ActivityChart days={activity} mine={isTherapist} withAssessments={clinicalEvaluationEnabled()} /> : null}
        {showFollowUps ? (
          <Card
            title="نیازمند پیگیری"
            description={`ارزیابی مجدد هر ${toFaDigits(followUps.interval)} روز${followUps.overdue ? `؛ ${toFaDigits(followUps.overdue)} دوره با تأخیر` : ""}`}
            actions={<span className="num rounded-full bg-[#fff1dd] px-2.5 py-1 text-xs font-bold text-[#ae6c20]">{toFaDigits(followUps.total)} مورد</span>}
          >
            <FollowUpList items={followUps.items} />
            <Link href="/progress" className="btn btn-secondary mt-2 w-full">
              مشاهده روند بهبود همه‌ی بیماران
            </Link>
          </Card>
        ) : (
          todaysCard
        )}
      </div>

      {showFollowUps ? todaysCard : null}

      {awaitingRecord.length || stats.pendingMemberships ? (
        <Card title="موارد نیازمند توجه" description="فقط از داده‌هایی که اجازه‌ی دیدنشان را دارید">
          <ul className="divide-y divide-line-soft">
            {awaitingRecord.slice(0, 5).map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-2.5">
                <span aria-hidden className="grid size-9 place-items-center rounded-[11px] bg-amber-50 text-amber-800">
                  <AlertIcon className="size-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink">ثبت جلسه‌ی {x.patientName}</span>
                  <span className="num block text-xs text-ink-muted">
                    نوبت {toFaDigits(x.localStart)} تا {toFaDigits(x.localEnd)} · {x.therapistName}
                  </span>
                </span>
                {canSeeEpisodes ? (
                  <Link href={`/sessions/${x.id}`} className="btn btn-secondary min-h-9 px-3 text-sm">
                    ثبت جلسه
                  </Link>
                ) : null}
              </li>
            ))}
            {stats.pendingMemberships ? (
              <li className="flex items-center gap-3 py-2.5">
                <span aria-hidden className="grid size-9 place-items-center rounded-[11px] bg-info-50 text-info">
                  <UsersIcon className="size-4.5" />
                </span>
                <span className="min-w-0 flex-1 text-sm font-bold text-ink">{fa(stats.pendingMemberships)} درخواست عضویت در انتظار تأیید</span>
                <Link href="/settings/members" className="btn btn-secondary min-h-9 px-3 text-sm">
                  بررسی
                </Link>
              </li>
            ) : null}
          </ul>
        </Card>
      ) : null}

      {active ? (
        <Card
          title="دوره‌های درمان فعال"
          description="جدیدترین دوره‌های در جریان"
          actions={
            <Link href="/episodes" className="text-sm font-semibold text-brand-600 hover:underline">
              همه دوره‌ها
            </Link>
          }
        >
          {active.items.length === 0 ? (
            <EmptyState
              title="هنوز دوره‌ی فعالی نیست"
              action={can(ctx, "patient.write") ? <ButtonLink href="/patients/new">پذیرش اولین بیمار</ButtonLink> : null}
            >
              با پذیرش بیمار و شروع دوره درمان، دوره‌ها اینجا نمایش داده می‌شوند.
            </EmptyState>
          ) : (
            <Table head={["بیمار", "صاحب", "مسیر بالینی", "تشخیص", "درمانگر", "شروع"]}>
              {active.items.map((e) => (
                <Tr key={e.id}>
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <PetAvatar species={e.speciesCode} />
                      <span className="min-w-36">
                        <Link href={`/episodes/${e.id}`} className="font-bold text-ink hover:text-brand-600">
                          {e.patientName}
                        </Link>
                        <span className="ltr num block whitespace-nowrap text-xs text-ink-faint">{e.patientCode}</span>
                      </span>
                    </span>
                  </Td>
                  <Td>
                    {e.ownerName}
                    <div className="ltr num text-xs text-ink-faint">{e.ownerMobile ? toFaDigits(e.ownerMobile) : ""}</div>
                  </Td>
                  <Td>
                    <StatusBadge tone="blue">{label("track", e.primaryTrack)}</StatusBadge>
                  </Td>
                  <Td className="max-w-xs truncate">{e.diagnosisText}</Td>
                  <Td className="whitespace-nowrap">{e.clinicianName ?? "—"}</Td>
                  <Td className="num whitespace-nowrap">{formatJalali(e.startDate)}</Td>
                </Tr>
              ))}
            </Table>
          )}
        </Card>
      ) : (
        <NoticeBanner title={`نقش «${roleName}» به جزئیات بالینی دسترسی ندارد`} action={{ href: "/patients", label: "بیماران" }}>
          از بخش بیماران برای پذیرش و جست‌وجو استفاده کنید.
        </NoticeBanner>
      )}
    </div>
  );
}
