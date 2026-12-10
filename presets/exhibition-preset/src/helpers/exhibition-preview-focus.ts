import type { ExhibitionPreviewField } from "./exhibition-preview-field";

const container =
  /^container_(.+)_(Manifest|Canvas|Annotation|ContentResource|Range)_(label|summary|rights|value|metadata|requiredStatement)(?:_(label|value))?$/;

/** The preview field edited by a focused sidebar or canvas control, if there is one. */
export function previewFieldForElement(element: Element): ExhibitionPreviewField | null {
  const body = element.closest<HTMLElement>("[data-preview-body]");
  if (body) return { resource: { id: body.dataset.previewBody!, type: "TextualBody" }, path: "/value" };

  const row = element.closest<HTMLElement>("[data-metadata-index]");
  for (
    let node = element.closest('[id^="container_"]');
    node;
    node = node.parentElement?.closest('[id^="container_"]') ?? null
  ) {
    const match = container.exec(node.id);
    if (!match) continue;
    const [, id, type, property, member] = match as unknown as [string, string, string, string, string | undefined];
    let path = `/${property}${member ? `/${member}` : ""}`;
    if (property === "metadata") {
      if (!row) return null;
      const part = element.closest('[id$="_value_container"]') ? "value" : "label";
      path = `/metadata/${row.dataset.metadataIndex}/${part}`;
    }
    return { resource: { id: id!, type: type === "ContentResource" ? "TextualBody" : type! }, path };
  }
  return null;
}
