import { removeOrganizationLogo, setOrganizationLogo } from "@/modules/files/service";
import { api } from "@/shared/http/api";
import { readMultipartFile } from "@/shared/http/multipart";

/** multipart/form-data: `file` (PNG/JPEG/WebP ≤ 2 MB). Replaces the current logo. */
export const PUT = api(async ({ ctx, req }) => {
  const { upload } = await readMultipartFile(req, 2 * 1024 * 1024);
  await setOrganizationLogo(ctx, upload);
  return null;
});

export const DELETE = api(async ({ ctx }) => {
  await removeOrganizationLogo(ctx);
  return null;
});
