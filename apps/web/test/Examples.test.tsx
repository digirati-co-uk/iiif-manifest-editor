import type { Vault } from "@iiif/helpers";
import { EditorI18nProvider } from "@manifest-editor/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { examples } from "../../../examples.json";
import ExampleEditor from "../src/components/example-editor/ExampleEditor";
import { ExampleListing } from "../src/components/example-listing/ExampleListing";
import { createWebI18n } from "../src/i18n/WebI18nProvider";

const io = vi.hoisted(() => ({ push: vi.fn(), save: vi.fn(), fetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: io.push }) }));
vi.mock("idb-keyval", () => ({ createStore: vi.fn(), set: io.save }));
vi.mock("manifest-editor", () => ({
  ManifestEditor({ vault, data }: { vault: Vault; data: { id: string } }) {
    if (!vault.requestStatus(data.id)) vault.loadManifestSync(data.id, data);
    return (
      <button onClick={() => vault.modifyEntityField({ id: data.id, type: "Manifest" }, "label", { en: ["Edited"] })}>
        Change title
      </button>
    );
  },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: ReturnType<typeof createRoot>;
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function mount(children: React.ReactNode) {
  vi.stubGlobal("fetch", io.fetch);
  const runtime = createWebI18n();
  await runtime.select({});
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root.render(
      <EditorI18nProvider instance={runtime}>
        <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
      </EditorI18nProvider>
    )
  );
}
async function button(label: string) {
  return vi.waitFor(() => {
    const result = Array.from(document.querySelectorAll("button")).find((el) => el.textContent === label);
    if (!result) throw new Error(label);
    return result;
  });
}
const example = examples[0]!;
const manifest = { id: example.url, type: "Manifest", label: { en: ["Original"] }, items: [] };

it("filters the library by institution and keeps links unique", async () => {
  await mount(<ExampleListing examples={examples} />);
  const links = () => Array.from(document.links, (link) => link.pathname);
  expect(new Set(links()).size).toBe(examples.length);
  const input = document.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "tu delft");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(links()).toEqual(["/examples/culemborg"]);
});

it("saves the edited preview only on request and opens its own project", async () => {
  io.fetch.mockResolvedValue(Response.json(manifest));
  await mount(<ExampleEditor example={example} />);
  const edit = await button("Change title");
  await act(async () => edit.click());
  expect(io.save).not.toHaveBeenCalled();
  const copy = await button("Edit a copy");
  await act(async () => copy.click());
  await vi.waitFor(() => expect(io.save).toHaveBeenCalledTimes(1));
  const [id, project] = io.save.mock.calls[0]!;
  expect(project.resource.label.en).toEqual(["Edited"]);
  expect(project.vaultData.entities.Manifest[manifest.id].label.en).toEqual(["Edited"]);
  expect(io.push).toHaveBeenCalledWith(`/editor/${id}`);
  expect(io.fetch).toHaveBeenCalledTimes(1);
});

it("keeps navigation available and retries a failed manifest without creating a project", async () => {
  io.fetch.mockResolvedValueOnce(new Response(null, { status: 404 })).mockResolvedValueOnce(Response.json(manifest));
  await mount(<ExampleEditor example={example} next={examples[1]} />);
  const retry = await button("Try again");
  expect(document.querySelector('a[href="/?tab=examples"]')).toBeTruthy();
  expect(document.querySelector('a[href="/examples/poems"]')).toBeTruthy();
  await act(async () => retry.click());
  await button("Edit a copy");
  expect(io.save).not.toHaveBeenCalled();
});
