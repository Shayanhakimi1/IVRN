import { decideClinician } from "@/modules/accounts/service";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

const ACTIONS = { approve: "approve", reject: "reject", suspend: "suspend" } as const;

export const POST = api<{ id: string; action: string }>(async ({ ctx, params, body }) => {
  const decision = ACTIONS[params.action as keyof typeof ACTIONS];
  if (!decision) throw errors.notFound();
  const { note } = ((await body()) ?? {}) as { note?: string };
  await decideClinician(ctx, params.id, { decision, note });
  return null;
});
