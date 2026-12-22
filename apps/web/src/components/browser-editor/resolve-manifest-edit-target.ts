import type { Vault } from "@iiif/helpers/vault";
import type { EditableResource, Resource } from "@manifest-editor/shell";

// Follow containment only: an annotation's target or a range reference is not its parent.
export function resolveManifestEditTarget(resource: Resource, root: Resource, vault: Vault) {
  if (resource.type === "Range") return { panel: "range-workbench", sidebar: "@manifest-editor/ranges-listing" };
  const hierarchy = ["Manifest", "Canvas", "AnnotationPage", "Annotation", "ContentResource"];
  const depth = hierarchy.indexOf(resource.type);
  if (depth < 1) return { panel: "overview" };
  const ancestors: EditableResource[] = [];
  function find(parent: Resource, level: number): Omit<EditableResource, "resource"> | undefined {
    const entity = vault.get(parent) as Record<string, unknown>;
    const properties = parent.type === "Annotation" ? ["body"] : ["items", "annotations"];
    for (const property of properties) {
      const children = entity?.[property];
      if (!Array.isArray(children)) continue;
      for (const [index, child] of children.entries()) {
        const ref = child?.type === "SpecificResource" ? child.source : child;
        if (!ref?.id || ref.type !== hierarchy[level]) continue;
        const context = { parent, property, index };
        if (ref.id === resource.id && ref.type === resource.type) return context;
        if (level >= depth) continue;
        ancestors.push({ ...context, resource: { type: "SpecificResource", source: ref } });
        const found = find(ref, level + 1);
        if (found) return found;
        ancestors.pop();
      }
    }
  }
  const context = find(root, 1);
  if (context) {
    return { panel: "current-canvas", sidebar: "canvas-listing", ancestors, context };
  }
  return { panel: "overview" };
}
