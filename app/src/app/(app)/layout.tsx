import { Suspense } from "react";
import { HashScroll } from "@/ui/hash-scroll";
import { ShellFrame } from "./shell";
import { Sidebar, SidebarBrand } from "./sidebar";
import { Topbar } from "./topbar";

function TopbarFallback() {
  return <div className="h-[66px] border-b border-line-soft bg-white print:hidden" />;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Suspense fallback={null}>
        <HashScroll />
      </Suspense>
      <a href="#main" className="skip-link">
        رفتن به محتوا
      </a>
      {/* Navigation depends on the session, so it streams in behind boundaries. */}
      <ShellFrame
        sidebar={
          <Suspense fallback={<SidebarBrand />}>
            <Sidebar />
          </Suspense>
        }
        topbar={
          <Suspense fallback={<TopbarFallback />}>
            <Topbar />
          </Suspense>
        }
      >
        {children}
      </ShellFrame>
    </>
  );
}
