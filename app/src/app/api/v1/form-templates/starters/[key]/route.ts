import { importStarterTemplate } from "@/modules/templates/service";
import { api } from "@/shared/http/api";

/** Imports the starter form as template + draft version; its measures are adopted as drafts. */
export const POST = api<{ key: string }>(async ({ ctx, params }) => importStarterTemplate(ctx, params.key), { status: 201 });
