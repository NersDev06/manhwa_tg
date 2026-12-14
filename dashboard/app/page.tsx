import { authorized } from "@/lib/auth";
import Control from "./control";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const [{ tab }, initialAuth] = await Promise.all([searchParams, authorized()]);
  return <Control initialAuth={initialAuth} initialTab={typeof tab === "string" ? tab : undefined} />;
}
