"use client";

import { deleteExerciseAction, prescribeExerciseAction, stopExerciseAction } from "@/app/actions/sessions";
import { formatDateTimeFa, toFaDigits } from "@/shared/dates/jalali";
import { StatusBadge } from "../components";
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField, useFormCtx } from "../form";
import { label } from "../labels";

// Legacy HomeExercises.aspx: «نوع تمرین، تعداد تکرار در روز، زمان هر تمرین، تعداد جلسات»
// and the grid «کدثبت، تاریخ ثبت، …».

export type HomeExercise = {
  id: string;
  exerciseName: string;
  repetitions: number | null;
  durationMinutes: number | null;
  sessionsCount: number | null;
  status: string;
  stoppedReason: string | null;
  createdAt: Date | string;
  guideTitle?: string | null;
};

const n = (v: number | null, unit = "") => (v == null ? "—" : `${toFaDigits(v)}${unit}`);

function DeleteButton() {
  const { pending } = useFormCtx();
  return (
    <button type="submit" disabled={pending} className="btn btn-ghost-danger min-h-8 px-3 text-xs">
      حذف
    </button>
  );
}

export function HomeExerciseList({ items, canManage, today }: { items: HomeExercise[]; canManage: boolean; today: string }) {
  if (items.length === 0) return <p className="text-sm text-ink-muted">تمرینی ثبت نشده است.</p>;
  return (
    <div className="-mx-5 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-xl text-right text-sm">
        <thead className="text-xs text-ink-muted">
          <tr className="border-b border-line-soft">
            {["کد ثبت", "تاریخ ثبت", "نوع تمرین", "تعداد تکرار در روز", "زمان هر تمرین", "تعداد جلسات", "وضعیت", ""].map((h, i) => (
              <th key={i} className="px-5 py-2 font-medium sm:px-6">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">
          {items.map((x, i) => {
            const registeredToday = new Date(x.createdAt).toLocaleDateString("en-CA", { timeZone: "Asia/Tehran" }) === today;
            return (
              <tr key={x.id} className="align-top">
                <td className="num px-5 py-2.5 text-ink-muted sm:px-6">{toFaDigits(items.length - i)}</td>
                <td className="num whitespace-nowrap px-5 py-2.5 sm:px-6">{formatDateTimeFa(x.createdAt).split(" ")[0]}</td>
                <td className="px-5 py-2.5 font-semibold text-ink sm:px-6">
                  {x.exerciseName}
                  {x.guideTitle ? <span className="mt-0.5 block text-xs font-normal text-purple">فیلم آموزشی: {x.guideTitle}</span> : null}
                </td>
                <td className="num px-5 py-2.5 sm:px-6">{n(x.repetitions)}</td>
                <td className="num px-5 py-2.5 sm:px-6">{n(x.durationMinutes, " دقیقه")}</td>
                <td className="num px-5 py-2.5 sm:px-6">{n(x.sessionsCount)}</td>
                <td className="px-5 py-2.5 sm:px-6">
                  <StatusBadge tone={x.status === "active" ? "green" : "neutral"}>{label("exerciseStatus", x.status)}</StatusBadge>
                  {x.stoppedReason ? <p className="mt-1 text-xs text-ink-muted">{x.stoppedReason}</p> : null}
                </td>
                <td className="px-5 py-2.5 sm:px-6">
                  {canManage && x.status === "active" ? (
                    registeredToday ? (
                      // Legacy rule: deleting is possible only on the day of registration.
                      <ActionForm action={deleteExerciseAction.bind(null, x.id)}>
                        <DeleteButton />
                      </ActionForm>
                    ) : (
                      <details>
                        <summary className="cursor-pointer whitespace-nowrap text-xs font-semibold text-danger">توقف</summary>
                        <ActionForm action={stopExerciseAction.bind(null, x.id)} className="mt-2 space-y-2">
                          <TextField label="دلیل توقف" name="reason" required />
                          <SubmitButton variant="secondary">ثبت توقف</SubmitButton>
                          <FormMessage />
                        </ActionForm>
                      </details>
                    )
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function PrescribeExerciseForm({ episodeId, guides = [] }: { episodeId: string; guides?: { value: string; label: string }[] }) {
  return (
    <ActionForm action={prescribeExerciseAction.bind(null, episodeId)} resetOnSuccess className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <TextField label="نوع تمرین" name="exerciseName" required />
        <TextField label="تعداد تکرار در روز" name="repetitions" type="number" min={1} max={500} ltr />
        <TextField label="زمان هر تمرین (دقیقه)" name="durationMinutes" type="number" min={1} max={240} ltr />
        <TextField label="تعداد جلسات" name="sessionsCount" type="number" min={1} max={365} ltr />
      </div>
      {/* Not in the legacy form: the training video the owner sees on the program link. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="فیلم آموزشی برای صاحب حیوان"
          name="guideId"
          options={guides}
          placeholder={guides.length ? "بدون فیلم" : "هنوز فیلمی در «فیلم‌های آموزشی» نیست"}
          hint="روی لینک برنامه‌ی تمرین کنار این تمرین نمایش داده می‌شود."
        />
        <TextField label="توضیح برای صاحب حیوان" name="instructions" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>ثبت اطلاعات</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}
