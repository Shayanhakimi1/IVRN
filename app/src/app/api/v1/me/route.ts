import { getMe } from "@/modules/auth/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx }) => getMe(ctx));
