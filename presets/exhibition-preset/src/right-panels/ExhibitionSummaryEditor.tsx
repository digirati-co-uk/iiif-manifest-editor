import type { InternationalString } from "@iiif/presentation-3";
import { Sidebar, SidebarContent } from "@manifest-editor/components";
import {
  HTMLEditor,
  LanguageMapEditor,
  LanguageFieldEditor,
  InputContainer,
  InputFieldset,
  InputLabel,
  TiptapLanguageFieldEditor,
  type MetadataSave,
} from "@manifest-editor/editors";
import {
  type EditorDefinition,
  ResourceEditingProvider,
  useEditor,
} from "@manifest-editor/shell";
import { useEffect, useMemo, useRef } from "react";
import { useCanvas, useVault } from "react-iiif-vault";
import { isEditableExhibitionCanvas, isInfoBoxCanvas } from "../helpers";
import { getHtmlPaintings, useSlideshowWorkbenchState } from "../slideshow-content-positioning";
import { normalizeSummaryForSave, summaryFieldValue } from "./summary-html";
import { isOpeningSplashResource } from "./opening-splash";
import { ExhibitionMetadataTab } from "../metadata/ExhibitionMetadataPanel";

export const exhibitionSummaryEdtior: EditorDefinition = {
  id: "@exhibition/summary-editor",
  supports: {
    edit: true,
    properties: ["summary", "requiredStatement"],
    resourceTypes: ["Canvas"],
    custom: (editingResource, vault) => {
      const { resource } = editingResource;
      if (!isEditableExhibitionCanvas(resource as any, vault)) return false;
      // These surfaces edit their copy in their main exhibition panels.
      return !isOpeningSplashResource(editingResource, vault) && !isInfoBoxCanvas(resource as any, vault);
    },
  },
  label: "Text content",
  component: () => <ExhibitionSummaryPanel />,
};

export function ExhibitionSummaryPanel() {
  return (
    <Sidebar>
      <SidebarContent padding>
        <ExhibitionSummaryContent />
      </SidebarContent>
    </Sidebar>
  );
}

export function ExhibitionSummaryContent() {
  const setCenterPanelMode = useSlideshowWorkbenchState((state) => state.setCenterPanelMode);
  const canvas = useCanvas();

  useEffect(() => {
    setCenterPanelMode("preview");
  }, [setCenterPanelMode]);

  if (!canvas) return null;

  return (
    <ResourceEditingProvider resource={canvas}>
      <LanguageMapEditor dispatchType="label" />
      <HtmlPaintingEditors />
      <ExhibitionHtmlSummaryEditor resource={canvas} />
      <ExhibitionRequiredStatementEditor />
      <ExhibitionTextMetadata />
    </ResourceEditingProvider>
  );
}

// Standard HTML canvases store their text on painting bodies, independently of the canvas summary.
export function HtmlPaintingEditors() {
  const canvas = useCanvas();
  const vault = useVault();
  return (
    <>
      {getHtmlPaintings(vault, canvas).map((annotation) => (
        <ResourceEditingProvider key={annotation.id} resource={annotation}>
          <HTMLEditor />
        </ResourceEditingProvider>
      ))}
    </>
  );
}

/** Descriptive metadata sits at the bottom of every slide's text content. Render inside a ResourceEditingProvider. */
export function ExhibitionTextMetadata() {
  return (
    <section aria-labelledby="exhibition-text-metadata" className="mt-6">
      <h3 id="exhibition-text-metadata" className="m-0 mb-3 text-sm font-semibold">
        Metadata
      </h3>
      <ExhibitionMetadataTab embedded />
    </section>
  );
}

export function ExhibitionRequiredStatementEditor() {
  const { descriptive } = useEditor();
  const { requiredStatement } = descriptive;
  const statement = requiredStatement.get();

  return (
    <InputContainer $wide id={requiredStatement.containerId()}>
      <InputLabel htmlFor={requiredStatement.focusId()}>Required statement</InputLabel>
      <InputFieldset id={requiredStatement.focusId()}>
        <LanguageFieldEditor
          containerId={`${requiredStatement.containerId()}_label`}
          focusId={`${requiredStatement.focusId()}_label`}
          label="Label"
          fields={statement?.label || { none: [] }}
          onSave={(e: any) => requiredStatement.updateLabel(e.toInternationalString())}
        />
        <LanguageFieldEditor
          containerId={`${requiredStatement.containerId()}_value`}
          focusId={`${requiredStatement.focusId()}_value`}
          label="Value"
          disallowHTML={false}
          fields={statement?.value || { none: [] }}
          onSave={(e: any) => requiredStatement.update(e.toInternationalString())}
        />
      </InputFieldset>
    </InputContainer>
  );
}

export function ExhibitionHtmlSummaryEditor({
  resource,
}: {
  resource: { id: string; type?: string; summary?: InternationalString | null };
}) {
  const vault = useVault();
  const typed = useRef<{ id: string; value: InternationalString } | null>(null);
  const fields = useMemo(
    () => summaryFieldValue(resource.summary, typed.current?.id === resource.id ? typed.current.value : null),
    [resource.id, resource.summary],
  );

  const saveSummary: MetadataSave = (data) => {
    const value = data.toInternationalString();
    typed.current = { id: resource.id, value };
    vault.modifyEntityField(
      resource as any,
      "summary",
      normalizeSummaryForSave(value),
    );
  };

  return (
    <TiptapLanguageFieldEditor
      key={resource.id}
      containerId={`container_${resource.id}_${resource.type}_summary`}
      label="summary"
      disallowHTML={false}
      metadataKey="summary"
      fields={fields}
      onSave={saveSummary}
    />
  );
}
