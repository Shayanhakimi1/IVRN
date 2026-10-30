import type { AnswerView } from "@/modules/assessments/service";
import type { InitialAnswers } from "@/ui/assessment/assessment-fields";

/** Current answers keyed the way the form renders them (`${fieldId}|${instanceKey}`). */
export function initialAnswers(answers: AnswerView[]): InitialAnswers {
  return Object.fromEntries(answers.map((a) => [`${a.fieldId}|${a.instanceKey}`, { value: a.value, missingReason: a.missingReason }]));
}
