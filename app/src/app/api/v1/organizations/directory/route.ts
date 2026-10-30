import { getOrganizationDirectory } from "@/modules/organizations/service";
import { api } from "@/shared/http/api";

export const GET = api(async () => getOrganizationDirectory(), { auth: false });
