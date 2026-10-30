import { z } from "zod";

// Persian default messages for every schema; explicit messages in schemas still take precedence.
z.config(z.locales.fa());
z.config({
  customError: (issue) => {
    // Empty fields are dropped from the form data, so a missing value means "required".
    if (issue.input === undefined || issue.input === null || issue.input === "") {
      return "این فیلد الزامی است.";
    }
    if (issue.code === "invalid_value") return "گزینه انتخاب‌شده معتبر نیست.";
    return undefined;
  },
});
