import { createPasswordResetLink } from "@/modules/auth/passwords";
import { api } from "@/shared/http/api";

/** Returns a one-time link for an admin to hand to the user; it is not stored in plain text. */
export const POST = api<{ id: string }>(async ({ ctx, params }) => createPasswordResetLink(ctx, params.id), { status: 201 });
