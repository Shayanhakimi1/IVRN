import { addReferralImage } from "@/modules/referrals/service";
import { api } from "@/shared/http/api";
import { readMultipartFile } from "@/shared/http/multipart";

/** multipart/form-data: `file` (JPG/PNG/WebP/PDF ≤ 15 MB), `kind`, optional `caption`, `takenOn`. */
export const POST = api<{ id: string }>(
  async ({ ctx, params, req }) => {
    const { upload, fields } = await readMultipartFile(req, 15 * 1024 * 1024);
    return addReferralImage(ctx, params.id, upload, Object.fromEntries(fields));
  },
  { status: 201 },
);
