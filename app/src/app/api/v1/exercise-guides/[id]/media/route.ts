import { addGuideMediaStream } from "@/modules/exercises/service";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

/**
 * Uploads a training video or photo of a guide. The body is the file itself (not a form), so a
 * large phone video is written to disk as it arrives; ?name= carries the file name, ?caption= an
 * optional caption.
 */
export const POST = api<{ id: string }>(
  async ({ ctx, req, params, query }) => {
    if (!req.body) throw errors.validation([{ field: "file", rule: "required", message: "فایلی انتخاب نشده است." }]);
    return addGuideMediaStream(ctx, params.id, { name: query.name ?? "file", body: req.body }, { caption: query.caption || undefined });
  },
  { status: 201 },
);
