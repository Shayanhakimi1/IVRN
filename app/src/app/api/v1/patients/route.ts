import { createPatient, searchPatients } from "@/modules/patients/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx, query }) => searchPatients(ctx, query));
export const POST = api(async ({ ctx, body }) => createPatient(ctx, await body()), { status: 201 });
