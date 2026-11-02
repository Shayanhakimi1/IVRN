import { manageAccount } from "@/modules/accounts/service";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

const ACTIONS = { suspend: "suspend", reactivate: "reactivate", delete: "delete" } as const;

/** Body: { note, confirm } — a reason for suspend and delete, and confirm: true to delete. */
export const POST = api<{ id: string; action: string }>(async ({ ctx, params, body }) => {
  const action = ACTIONS[params.action as keyof typeof ACTIONS];
  if (!action) throw errors.notFound();
  const { note, confirm } = ((await body()) ?? {}) as { note?: string; confirm?: boolean };
  return manageAccount(ctx, params.id, { action, note, confirm });
});
