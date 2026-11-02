import { addOwnCenter } from "@/modules/organizations/service";
import { api } from "@/shared/http/api";

/** A therapist registers a center that is not in Pet Physio and becomes its admin. */
export const POST = api(async ({ ctx, body }) => addOwnCenter(ctx, await body()), { status: 201 });
