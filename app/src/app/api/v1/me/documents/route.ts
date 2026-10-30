import { listMyDocuments, uploadClinicianDocument } from "@/modules/files/service";
import { api } from "@/shared/http/api";
import { readMultipartFile } from "@/shared/http/multipart";

export const GET = api(async ({ ctx }) => listMyDocuments(ctx));

/** multipart/form-data: `file` (PDF/PNG/JPEG/WebP ≤ 8 MB) and `documentKind`. */
export const POST = api(
  async ({ ctx, req }) => {
    const { upload, fields } = await readMultipartFile(req, 8 * 1024 * 1024);
    return uploadClinicianDocument(ctx, upload, fields.get("documentKind"));
  },
  { status: 201 },
);
