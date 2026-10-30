/** In-app notifications: who is told what, and only their own. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { resetPasswordWithToken } from "@/modules/auth/passwords";
import { createMemberAccount } from "@/modules/memberships/service";
import { countUnread, listNotifications, markRead } from "@/modules/notifications/service";
import { acceptReferral, createReferral, declineReferral } from "@/modules/referrals/service";
import { addMember, closeMigrator, contextFor, createOrganization, createPlatformAdmin, meta, PASSWORD, resetDb } from "../support/fixtures";

let platform: AuthContext;
let admin: AuthContext;
let orgId: string;
let physioA: { ctx: AuthContext; userId: string };
let physioB: { ctx: AuthContext; userId: string };
let referrer: AuthContext;

const kinds = async (ctx: AuthContext) => (await listNotifications(ctx)).items.map((n) => n.kind);
const referral = (over: Record<string, unknown> = {}) => ({
  targetOrganizationId: orgId,
  patient: { name: "پاپی", speciesCode: "dog", sexCode: "female" },
  owner: { fullName: "مریم نادری", mobile: "09125550000" },
  clinical: { diagnosisText: "شکستگی استخوان ران" },
  ...over,
});

beforeEach(async () => {
  await resetDb();
  platform = (await createPlatformAdmin()).ctx;
  const org = await createOrganization({ platformAdmin: platform });
  orgId = org.organizationId;
  admin = await contextFor(org.adminUsername);
  physioA = await addMember(admin, orgId, "clinician");
  physioB = await addMember(admin, orgId, "clinician");
  const username = `ref.${Date.now()}`;
  const acc = await createMemberAccount(admin, { username, fullName: "دکتر جراح", mobile: "09121110000", roleCode: "referrer" });
  await resetPasswordWithToken(acc.setPasswordUrl.split("/").pop()!, { newPassword: PASSWORD, passwordRepeat: PASSWORD }, meta());
  referrer = await contextFor(username);
});
afterAll(closeMigrator);

describe("notifications", () => {
  it("the platform admin hears of a new center; the center admin of the decision and membership requests", async () => {
    expect(await kinds(platform)).toContain("organization_registered");
    expect(await kinds(admin)).toEqual(expect.arrayContaining(["organization_decided", "membership_requested"]));
    expect((await listNotifications(admin)).items.find((n) => n.kind === "organization_decided")?.title).toMatch(/تأیید شد/);
  });

  it("a referral reaches the chosen physiotherapist only; the decision reaches the referrer only", async () => {
    const r = await createReferral(referrer, referral({ targetTherapistId: physioA.userId }));
    expect(await kinds(physioA.ctx)).toContain("referral_received");
    expect(await kinds(physioB.ctx)).not.toContain("referral_received");
    const n = (await listNotifications(physioA.ctx)).items.find((x) => x.kind === "referral_received")!;
    expect(n).toMatchObject({ title: "ارجاع تازه برای فیزیوتراپی: پاپی", body: "از بخش جراحی همین مرکز", href: `/referrals/${r.id}` });

    await acceptReferral(physioA.ctx, r.id, { primaryTrack: "orthopedics" });
    const told = (await listNotifications(referrer)).items.find((x) => x.kind === "referral_accepted")!;
    expect(told.title).toBe("ارجاع پاپی پذیرفته شد");
    expect(told.href).toBe(`/referrals/${r.id}`); // never the episode: the referrer does not see treatment
    expect(await kinds(physioA.ctx)).not.toContain("referral_accepted"); // the actor is not told of their own act
  });

  it("without a chosen therapist every physiotherapist is told; a decline carries its reason", async () => {
    const r = await createReferral(referrer, referral({ patient: { name: "ببری", speciesCode: "cat", sexCode: "male" } }));
    expect(await kinds(physioA.ctx)).toContain("referral_received");
    expect(await kinds(physioB.ctx)).toContain("referral_received");
    await declineReferral(physioB.ctx, r.id, { reason: "به جراحی دوباره نیاز دارد." });
    expect((await listNotifications(referrer)).items[0]).toMatchObject({ kind: "referral_declined", body: "به جراحی دوباره نیاز دارد." });
  });

  it("each user reads and marks only their own notifications", async () => {
    await createReferral(referrer, referral());
    const unread = await countUnread(physioA.ctx);
    expect(unread).toBeGreaterThan(0);
    const mine = (await listNotifications(physioA.ctx, { unread: "true" })).items;
    await markRead(physioB.ctx, { ids: mine.map((n) => n.id) }); // someone else's ids: no effect
    expect(await countUnread(physioA.ctx)).toBe(unread);
    await markRead(physioA.ctx, { ids: [mine[0].id] });
    expect(await countUnread(physioA.ctx)).toBe(unread - 1);
    await markRead(physioA.ctx);
    expect(await countUnread(physioA.ctx)).toBe(0);
  });
});
