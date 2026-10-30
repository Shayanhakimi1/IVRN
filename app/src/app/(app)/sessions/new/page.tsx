import { redirect } from "next/navigation";
import { Suspense } from "react";

/**
 * Package route /sessions/new?episodeId= → the booking form («نوبت دهی», legacy DateReg)
 * on the episode page; a session is always booked inside an episode.
 */
async function Forward({ searchParams }: { searchParams: PageProps<"/sessions/new">["searchParams"] }) {
  const { episodeId } = await searchParams;
  redirect(typeof episodeId === "string" && /^[0-9a-f-]{36}$/i.test(episodeId) ? `/episodes/${episodeId}#booking` : "/episodes?status=active");
  return null;
}

export default function NewSessionRedirect({ searchParams }: PageProps<"/sessions/new">) {
  return (
    <Suspense fallback={null}>
      <Forward searchParams={searchParams} />
    </Suspense>
  );
}
