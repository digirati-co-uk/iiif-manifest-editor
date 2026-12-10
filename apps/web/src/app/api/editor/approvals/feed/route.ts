import { releaseFeed } from "../../../../../utilties/release-approvals/server";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return releaseFeed(request);
}
