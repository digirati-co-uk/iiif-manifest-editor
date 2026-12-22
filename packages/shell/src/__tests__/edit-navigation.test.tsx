import { Vault } from "@iiif/helpers/vault";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { VaultProvider } from "react-iiif-vault";
import { expect, test } from "vitest";
import { AppReactContext, PrimeAppReactContext, type MappedApp } from "../AppContext/AppContext";
import { AppResourceProvider } from "../AppResourceProvider/AppResourceProvider";
import { EditingStack, useEditingResource, useEditingResourceStack } from "../EditingStack/EditingStack";
import { LayoutProvider } from "../Layout/Layout.context-internal";
import { useLayoutActions, useLayoutState } from "../Layout/Layout.context";
const manifest = { id: "https://example.org/m", type: "Manifest" };
const canvas = { id: "https://example.org/second", type: "Canvas" };
const annotation = { id: "https://example.org/annotation", type: "Annotation" };

test.each([true, false])("opens the editor from a stacked tool with preset routing %s", async (routes) => {
  const vault = new Vault();
  const panel = (id: string) => ({ id, label: id, render: () => null });
  const app: MappedApp = {
    metadata: { id: "test", title: "Test" },
    layout: {
      centerPanels: ["overview", "custom", "tool"].map(panel),
      leftPanels: [{ ...panel("dialog"), modal: true }, panel("summary"), panel("canvases"), panel("diff")],
      rightPanels: [panel("@manifest-editor/editor")],
    },
    preset: routes
      ? {
          resolveEditTarget: (resource) =>
            resource.type === "Annotation"
              ? {
                  panel: "custom",
                  sidebar: "canvases",
                  ancestors: [{ resource: { type: "SpecificResource", source: canvas } }],
                  context: { parent: canvas, property: "annotations", index: 1 },
                }
              : { panel: "overview" },
        }
      : undefined,
  };
  let actions!: ReturnType<typeof useLayoutActions>;
  let state!: ReturnType<typeof useLayoutState>;
  let current!: ReturnType<typeof useEditingResource>;
  let parents!: ReturnType<typeof useEditingResourceStack>;
  function Probe() {
    actions = useLayoutActions();
    state = useLayoutState();
    current = useEditingResource();
    parents = useEditingResourceStack();
    const sidebar = state.leftPanel.current;
    useEffect(() => {
      if (sidebar === "canvases" || sidebar === "summary") {
        actions.edit(manifest);
        actions.rightPanel.close();
      }
    }, [sidebar]);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  try {
    await act(async () =>
      root.render(
        <PrimeAppReactContext.Provider value={app}>
          <AppReactContext.Provider value={{ appId: "test", instanceId: "test" }}>
            <VaultProvider vault={vault}>
              <AppResourceProvider resource={manifest}>
                <EditingStack>
                  <LayoutProvider>
                    <Probe />
                  </LayoutProvider>
                </EditingStack>
              </AppResourceProvider>
            </VaultProvider>
          </AppReactContext.Provider>
        </PrimeAppReactContext.Provider>
      )
    );
    await act(async () => {
      actions.open("overview");
      actions.stack("tool");
      actions.open("diff");
      actions.rightPanel.close();
    });
    await act(async () => actions.edit(annotation, undefined, { openInEditor: true, field: { path: "/label/en" } }));
    expect(state.leftPanel).toMatchObject({ open: true, current: routes ? "canvases" : "summary" });
    expect(state.centerPanel.current).toBe(routes ? "custom" : "overview");
    expect(state.rightPanel).toMatchObject({
      open: true,
      current: "@manifest-editor/editor",
      state: { property: "label" },
    });
    expect(current?.resource.source).toEqual(annotation);
    if (!routes) return;
    expect(current).toMatchObject({ parent: canvas, property: "annotations", index: 1 });
    expect(parents.map((item) => item.resource.source.id)).toEqual([canvas.id]);
    await act(async () => actions.edit(manifest, undefined, { openInEditor: true }));
    expect(state.centerPanel.current).toBe("overview");
    expect(state.leftPanel).toMatchObject({ open: true, current: "summary" });
    expect(state.rightPanel.open).toBe(true);
    expect(parents).toEqual([]);
  } finally {
    await act(async () => root.unmount());
  }
});
