import { listMemberDocuments } from "@/modules/files/service";
import { api } from "@/shared/http/api";

/** Documents of the center's members and applicants, grouped by user id. */
export const GET = api(async ({ ctx }) => Object.fromEntries(await listMemberDocuments(ctx)));
