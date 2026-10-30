import type { RoleCode } from "@/shared/db/schema/codes";
import { errors } from "@/shared/errors/app-error";
import type { Permission } from "./permissions";

/**
 * Who is calling, in which organization, with which permissions. Every service receives
 * this; the organization always comes from the server-side session, never from the client
 * (requirements §11.1).
 */
export type AuthContext = {
  userId: string;
  sessionId: string;
  isPlatformAdmin: boolean;
  /** Active organization; null when the user has no active approved membership selected. */
  organizationId: string | null;
  membershipId: string | null;
  roleCode: RoleCode | null;
  /** "all" = no facility restriction (decision D-09). */
  facilityIds: "all" | string[];
  permissions: ReadonlySet<Permission>;
  requestId: string;
  ip: string | null;
};

export type OrgContext = AuthContext & { organizationId: string; membershipId: string };

export function can(ctx: AuthContext, permission: Permission): boolean {
  return ctx.permissions.has(permission);
}

export function requirePermission(ctx: AuthContext, permission: Permission): void {
  if (!ctx.permissions.has(permission)) throw errors.forbidden();
}

/** Requires an active organization and the given permission inside it. */
export function requireOrg(ctx: AuthContext, permission?: Permission): OrgContext {
  if (!ctx.organizationId || !ctx.membershipId) {
    throw errors.forbidden("ابتدا یک مرکز فعال انتخاب کنید یا منتظر تأیید عضویت بمانید.");
  }
  if (permission) requirePermission(ctx, permission);
  return ctx as OrgContext;
}

export function canAccessFacility(ctx: AuthContext, facilityId: string): boolean {
  return ctx.facilityIds === "all" || ctx.facilityIds.includes(facilityId);
}
