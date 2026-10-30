import { createMemberAccount } from "@/modules/memberships/service";
import { api } from "@/shared/http/api";

/** A center admin (or the platform admin, with organizationId) creates an account; returns a one-time set-password link. */
export const POST = api(async ({ ctx, body }) => createMemberAccount(ctx, await body()), { status: 201 });
