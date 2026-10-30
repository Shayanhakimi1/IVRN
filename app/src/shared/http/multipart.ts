import "server-only";
import type { NextRequest } from "next/server";
import type { Upload } from "@/modules/files/service";
import { errors } from "@/shared/errors/app-error";

/** Reads one `file` field from a multipart request; size is checked before buffering. */
export async function readMultipartFile(req: NextRequest, maxBytes: number): Promise<{ upload: Upload; fields: FormData }> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxBytes + 64 * 1024) throw errors.validation([{ field: "file", rule: "size", message: "حجم فایل بیش از حد مجاز است." }]);
  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    throw errors.validation([{ field: "file", rule: "multipart", message: "درخواست باید multipart/form-data باشد." }]);
  }
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw errors.validation([{ field: "file", rule: "required", message: "فایلی انتخاب نشده است." }]);
  if (file.size > maxBytes) throw errors.validation([{ field: "file", rule: "size", message: "حجم فایل بیش از حد مجاز است." }]);
  return { upload: { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, fields: fd };
}
