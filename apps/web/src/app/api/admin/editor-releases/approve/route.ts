import type { NextRequest } from "next/server";
import { handleAction } from "../../../../../utilties/release-approvals/server";

export function POST(request: NextRequest) {
  return handleAction(request, "approve");
}
