import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/session";
import { AppNav } from "@/components/app-nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="flex h-full flex-col md:flex-row">
      <AppNav user={user} />
      <main className="min-h-0 min-w-0 flex-1 overflow-hidden pb-14 md:pb-0">{children}</main>
    </div>
  );
}
