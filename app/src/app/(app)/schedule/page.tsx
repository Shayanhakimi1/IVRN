import { redirect } from "next/navigation";
import { Suspense } from "react";

/** The day calendar moved to /sessions (package route «sessions»); old links keep working. */
async function Forward({ searchParams }: { searchParams: PageProps<"/schedule">["searchParams"] }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
  redirect(q.size ? `/sessions?${q}` : "/sessions");
  return null;
}

export default function ScheduleRedirect({ searchParams }: PageProps<"/schedule">) {
  return (
    <Suspense fallback={null}>
      <Forward searchParams={searchParams} />
    </Suspense>
  );
}
