import { redirect } from "next/navigation";
import { Suspense } from "react";

/**
 * Package route /episodes/new?patientId= → the legacy Admission form of that patient.
 * Without a patient the user starts from the patient list (a new episode needs one).
 */
async function Forward({ searchParams }: { searchParams: PageProps<"/episodes/new">["searchParams"] }) {
  const { patientId } = await searchParams;
  redirect(typeof patientId === "string" && /^[0-9a-f-]{36}$/i.test(patientId) ? `/patients/${patientId}/episodes/new` : "/patients");
  return null;
}

export default function NewEpisodeRedirect({ searchParams }: PageProps<"/episodes/new">) {
  return (
    <Suspense fallback={null}>
      <Forward searchParams={searchParams} />
    </Suspense>
  );
}
