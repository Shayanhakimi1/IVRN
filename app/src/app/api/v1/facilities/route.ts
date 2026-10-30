import { createFacility, listFacilities } from "@/modules/organizations/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx }) => listFacilities(ctx));
export const POST = api(async ({ ctx, body }) => createFacility(ctx, await body()), { status: 201 });
