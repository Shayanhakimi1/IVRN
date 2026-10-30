"use client";

import { useState, type InputHTMLAttributes } from "react";
import { maskJalaliTyping } from "@/shared/dates/jalali";

/** A plain-form Jalali date box (submits what is typed) that adds the slashes on phones. */
export function JalaliTextInput({ defaultValue, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "defaultValue" | "value" | "onChange"> & { defaultValue?: string }) {
  const [text, setText] = useState(defaultValue ?? "");
  return <input {...rest} inputMode="numeric" maxLength={10} placeholder="سال/ماه/روز" value={text} onChange={(e) => setText(maskJalaliTyping(e.target.value))} />;
}
