import { AdminPage } from "../../../../components/release-admin/releases";
import { loadAdminState } from "../../../../utilties/release-approvals/server";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  return <AdminPage state={await loadAdminState()} query={await searchParams} />;
}
