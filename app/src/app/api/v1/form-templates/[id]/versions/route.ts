import { createDraftVersion } from "@/modules/templates/service";
import { api } from "@/shared/http/api";

/** Opens a draft copied from the latest published version (or returns the open draft). */
export const POST = api<{ id: string }>(async ({ ctx, params }) => createDraftVersion(ctx, params.id), { status: 201 });
