import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { Spinner } from "@/components/ui";

/** Everything below depends on the signed-in farmer and today's date, so it renders per request. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<Spinner />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
