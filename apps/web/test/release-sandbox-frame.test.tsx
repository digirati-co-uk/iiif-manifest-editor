import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../src/app/(sandbox)/sandbox/editor-frame/route";
import { SANDBOX_FRAME_PATH } from "../src/utilties/release-approvals/contract";
import { getSandboxRelease } from "../src/utilties/release-approvals/server";

vi.mock("../src/utilties/release-approvals/server", () => ({ getSandboxRelease: vi.fn() }));

const version = "2.3.0";
const assetRoot = `https://cdn.jsdelivr.net/npm/manifest-editor@${version}/dist/browser`;
const descriptor = {
  version,
  buildId: "0".repeat(32),
  runtimeApiVersion: 2,
  reactMajor: 19,
  script: { url: `${assetRoot}/runtime.js`, integrity: `sha384-${"A".repeat(64)}` },
  stylesheet: { url: `${assetRoot}/runtime.css`, integrity: `sha384-${"B".repeat(64)}` },
};

function request(query = "") {
  return new Request(`https://editor.example${SANDBOX_FRAME_PATH}?${query}`);
}

describe("release sandbox document", () => {
  beforeEach(() => vi.resetAllMocks());

  it("enforces an opaque origin on direct responses, including errors", async () => {
    for (const query of ["", `version=${version}&preset=exhibition`]) {
      vi.mocked(getSandboxRelease).mockResolvedValue(descriptor);
      const response = await GET(request(query));
      const csp = response.headers
        .get("content-security-policy")
        ?.split(";")
        .map((value) => value.trim());
      expect(csp?.filter((value) => value.startsWith("sandbox"))).toEqual([
        "sandbox allow-scripts allow-forms allow-modals allow-downloads",
      ]);
      expect(csp).toContain("frame-ancestors 'self'");
      expect(csp).toContain("form-action 'none'");
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("passes only the server-validated descriptor to the sandbox", async () => {
    vi.mocked(getSandboxRelease).mockResolvedValue(descriptor);
    const response = await GET(
      request(`version=${version}&preset=exhibition&script=https://attacker.example/runtime.js`)
    );
    const document = await response.text();
    expect(getSandboxRelease).toHaveBeenCalledWith(version);
    expect(document).toContain(descriptor.script.url);
    expect(document).toContain(descriptor.stylesheet.integrity);
    expect(document).toContain('<body class="manifest-editor">');
    expect(document).toContain('"preset":"exhibition"');
    expect(document).toContain("Ferry on the Citarum River");
    expect(document).not.toContain("attacker.example");
  });

  it("explains incompatible runtime versions without including their assets", async () => {
    vi.mocked(getSandboxRelease).mockResolvedValue({ ...descriptor, runtimeApiVersion: 1 });
    const response = await GET(request(`version=${version}&preset=manifest`));
    const document = await response.text();
    expect(document).toContain("requires runtime API 1 and React 19");
    expect(document).not.toContain(descriptor.script.url);
  });
});
