import { getPatient, updatePatient } from "@/modules/patients/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => getPatient(ctx, params.id));
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await updatePatient(ctx, params.id, await body());
  return getPatient(ctx, params.id);
});
