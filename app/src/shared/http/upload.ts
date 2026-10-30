import "server-only";
import type { Upload } from "@/modules/files/service";
import { errors } from "@/shared/errors/app-error";

/** Reads the uploaded file from a form; the services re-check size and real type. */
export async function readUpload(fd: FormData, maxBytes: number, field = "file"): Promise<Upload> {
  const file = fd.get(field);
  if (!(file instanceof File) || file.size === 0) {
    throw errors.validation([{ field, rule: "required", message: "فایلی انتخاب نشده است." }]);
  }
  // Checked before reading the bytes into memory.
  if (file.size > maxBytes) {
    throw errors.validation([{ field, rule: "size", message: "حجم فایل بیش از حد مجاز است." }]);
  }
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}
