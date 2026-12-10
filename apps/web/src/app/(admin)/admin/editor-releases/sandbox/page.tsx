import { redirect } from "next/navigation";
import { SandboxPage } from "../../../../../components/release-admin/sandbox";
import { ADMIN_PATH } from "../../../../../utilties/release-approvals/contract";
import { loadAdminState } from "../../../../../utilties/release-approvals/server";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const state = await loadAdminState();
  if (state.kind !== "signed-in") redirect(ADMIN_PATH);
  return <SandboxPage state={state} query={await searchParams} />;
}
