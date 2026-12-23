import { isAudioCanvas } from "../audio-slide";
import { ExhibitionAudioWorkbench } from "./ExhibitionAudioEditor";
import { getCanvasLayout, getPaintingImages } from "@manifest-editor/editor-api";
import { ExhibitionImagesContent } from "./ExhibitionImagesEditor";
import { Sidebar, SidebarContent } from "@manifest-editor/components";
import { descriptiveProperties, LanguageMapEditor, linkingProperties } from "@manifest-editor/editors";
import { type EditorDefinition, ResourceEditingProvider, useLocalStorage } from "@manifest-editor/shell";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "react-aria-components";
import { useCanvas, useVault } from "react-iiif-vault";
import { isEditableExhibitionCanvas, isInfoBoxCanvas } from "../helpers";
import { RescaleSingleImagePrompt } from "../components/RescaleSingleImagePrompt";
import { supportsTourSteps, useSlideshowWorkbenchState } from "../slideshow-content-positioning";
import {
  ExhibitionHtmlSummaryEditor,
  ExhibitionRequiredStatementEditor,
  ExhibitionSummaryContent,
  HtmlPaintingEditors,
  ExhibitionTextMetadata,
} from "./ExhibitionSummaryEditor";
import { ExhibitionTourStepsContent } from "./ExhibitionTourSteps";
import { InfoBoxPanel } from "./InfoBoxPanel";
import { SlideBehavioursContent } from "./SlideBehaviours";
import { SlideshowContentPanel } from "./SlideshowContentPanel";

type EditingMode = "simple" | "advanced";
type WorkbenchPreset = "default" | "slideshow";
type RightPanelTab = "layout" | "images" | "content" | "summary" | "tour";

const defaultTabs: Array<{ id: RightPanelTab; label: string }> = [
  { id: "layout", label: "Layout" },
  { id: "images", label: "Images" },
  { id: "summary", label: "Text content" },
  { id: "tour", label: "Tour steps" },
];

const slideshowTabs: Array<{ id: RightPanelTab; label: string }> = [
  { id: "layout", label: "Layout" },
  { id: "images", label: "Images" },
  { id: "content", label: "Content" },
  { id: "summary", label: "Text content" },
  { id: "tour", label: "Tour steps" },
];

const modeOptions: Array<{ value: EditingMode; label: string }> = [
  { value: "simple", label: "Simple" },
  { value: "advanced", label: "Advanced" },
];

const workbenchStorageKey = "exhibition-right-panel-mode";
const toggleColours = {
  track: "#f5eaf0",
  active: "#b84c74",
  inactiveText: "#8b3f61",
  activeText: "#ffffff",
  activeShadow: "0 1px 3px rgba(15, 23, 42, 0.18)",
};

export const exhibitionWorkbenchEditor: EditorDefinition = {
  id: "@exhibition/workbench-editor",
  supports: {
    edit: true,
    properties: ["label", "summary", "requiredStatement", "behavior", "annotations"],
    resourceTypes: ["Canvas"],
    custom: ({ resource }, vault) => {
      if (!isEditableExhibitionCanvas(resource as any, vault)) return false;
      // In standalone-tab mode (non-slideshow presets) the workbench only shows
      // for info-box canvases; image canvases use the individual tabs instead.
      return isInfoBoxCanvas(resource as any, vault);
    },
  },
  label: "Canvas",
  component: () => <ExhibitionWorkbenchRightPanel />,
};

export const slideshowWorkbenchEditor: EditorDefinition = {
  ...exhibitionWorkbenchEditor,
  id: "@exhibition/slideshow-workbench-editor",
  supports: {
    ...exhibitionWorkbenchEditor.supports,
    // In slideshow mode (singleTab) the workbench handles ALL canvas types.
    custom: ({ resource }, vault) => isEditableExhibitionCanvas(resource as any, vault),
  },
  component: () => <ExhibitionWorkbenchRightPanel preset="slideshow" />,
};

function ExhibitionWorkbenchRightPanel({ preset = "default" }: { preset?: WorkbenchPreset }) {
  const [mode, setMode] = useLocalStorage<EditingMode>(workbenchStorageKey, "simple");
  const canvas = useCanvas();
  const vault = useVault();
  const isInfoBox = Boolean(canvas?.behavior?.includes("info"));
  const isAudioBox = isAudioCanvas(vault, canvas);
  const tourSupported = supportsTourSteps(vault, canvas);

  const tabs = useMemo(
    () => (preset === "slideshow" ? slideshowTabs : defaultTabs).filter((tab) => tab.id !== "tour" || tourSupported),
    [preset, tourSupported]
  );
  const [selectedTab, setSelectedTab] = useState<RightPanelTab>("layout");
  const [previewDetails, setPreviewDetails] = useState<"descriptive" | "linking" | null>(null);
  const requestedTab = useSlideshowWorkbenchState((state) => state.requestedTab);
  const clearRequestedTab = useSlideshowWorkbenchState((state) => state.clearRequestedTab);
  const setShowTourSteps = useSlideshowWorkbenchState((state) => state.setShowTourSteps);
  const setCenterPanelMode = useSlideshowWorkbenchState((state) => state.setCenterPanelMode);

  const initialisedCanvas = useRef<string | null>(null);
  useEffect(() => {
    if (!canvas || initialisedCanvas.current === canvas.id) return;
    initialisedCanvas.current = canvas.id;
    if (canvas && !isAudioCanvas(vault, canvas) && getCanvasLayout(vault, canvas.id)?.customised === false && !getPaintingImages(vault, canvas).length) {
      setSelectedTab("images");
      setCenterPanelMode("edit");
    }
  }, [canvas, vault, setCenterPanelMode]);

  useEffect(() => {
    // Sync center panel mode with the initially selected tab on mount
    if (selectedTab === "tour") {
      setCenterPanelMode("edit");
    } else if (selectedTab === "summary") {
      setCenterPanelMode("preview");
    }
    // Only run on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (requestedTab === "descriptive" || requestedTab === "linking") {
      setPreviewDetails(requestedTab);
      clearRequestedTab();
      return;
    }
    if (requestedTab) setPreviewDetails(null);
    if (isAudioBox) return;
    if (requestedTab && tabs.some((tab) => tab.id === requestedTab)) {
      const tab = requestedTab as RightPanelTab;
      setSelectedTab(tab);
      setShowTourSteps(tab === "tour");
      if (tab === "tour") {
        setCenterPanelMode("edit");
      } else if (tab === "summary") {
        setCenterPanelMode("preview");
      }
      clearRequestedTab();
    }
  }, [clearRequestedTab, isAudioBox, requestedTab, setCenterPanelMode, setShowTourSteps, tabs]);

  useEffect(() => {
    if (selectedTab === "tour" && !tourSupported) {
      setSelectedTab("layout");
      setShowTourSteps(false);
    }
  }, [selectedTab, setShowTourSteps, tourSupported]);

  const selectTab = (tab: RightPanelTab) => {
    setSelectedTab(tab);
    setShowTourSteps(tab === "tour");
    if (tab === "tour") {
      setCenterPanelMode("edit");
    } else if (tab === "summary") {
      setCenterPanelMode("preview");
    }
  };

  // For info-box canvases inside the slideshow singleTab context, render the
  // dedicated InfoBoxPanel directly — no nested tabs, no double toggle.
  if (previewDetails) {
    const editor = previewDetails === "descriptive" ? descriptiveProperties : linkingProperties;
    return (
      <Sidebar>
        <SidebarContent>
          <Button className="mx-4 mt-4 rounded border px-2 py-1 text-sm" onPress={() => setPreviewDetails(null)}>
            Back to slide settings
          </Button>
          {editor.component({})}
        </SidebarContent>
      </Sidebar>
    );
  }
  if (isAudioBox) return <ExhibitionAudioWorkbench />;

  if (isInfoBox) {
    return <InfoBoxPanel />;
  }

  return (
    <Sidebar>
      <SidebarContent className="bg-white px-6 pt-5 pb-20">
        <div className="flex justify-center">
          <SegmentedToggle value={mode} options={modeOptions} onChange={setMode} />
        </div>

        <div
          role="tablist"
          aria-label="Canvas editing sections"
          className="mt-5 grid border-b border-[#e4ddd6]"
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              id={`exhibition-workbench-tab-${tab.id}`}
              role="tab"
              aria-selected={selectedTab === tab.id}
              aria-controls={`exhibition-workbench-panel-${tab.id}`}
              className={[
                "exhibition-workbench-tab",
                "-mb-px border-b-[3px] border-transparent px-1 pb-3 text-center text-sm font-semibold",
                selectedTab === tab.id ? "border-me-primary-500 text-me-primary-500" : "exhibition-workbench-muted",
              ].join(" ")}
              onClick={() => selectTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div
          id={`exhibition-workbench-panel-${selectedTab}`}
          role="tabpanel"
          aria-labelledby={`exhibition-workbench-tab-${selectedTab}`}
          className="mt-8 px-4"
        >
          {selectedTab === "layout" ? (
            <>
              <RescaleSingleImagePrompt />
              <SlideBehavioursContent mode={mode} layoutContext={preset === "slideshow" ? "slideshow" : "default"} />
            </>
          ) : null}
          {selectedTab === "images" ? <ExhibitionImagesContent /> : null}
          {selectedTab === "content" ? <SlideshowContentPanel /> : null}
          {selectedTab === "summary" ? mode === "simple" ? <SimpleSummaryPanel /> : <ExhibitionSummaryContent /> : null}
          {selectedTab === "tour" ? (
            <ExhibitionTourStepsContent mode={mode} useSlideshowWorkbench={preset === "slideshow"} />
          ) : null}
        </div>
      </SidebarContent>
    </Sidebar>
  );
}

function SegmentedToggle<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Editing mode"
      className="grid w-full max-w-[240px] grid-cols-2 rounded-full p-1"
      style={{ backgroundColor: toggleColours.track }}
    >
      {options.map((option) => {
        const selected = value === option.value;
        return (
          <Button
            key={option.value}
            aria-pressed={selected}
            className="border-none rounded-full bg-transparent px-4 py-2 text-sm font-semibold transition-colors"
            style={{
              backgroundColor: selected ? toggleColours.active : "transparent",
              color: selected ? toggleColours.activeText : toggleColours.inactiveText,
              boxShadow: selected ? toggleColours.activeShadow : "none",
            }}
            onPress={() => onChange(option.value)}
          >
            {option.label}
          </Button>
        );
      })}
    </div>
  );
}

function SimpleSummaryPanel() {
  const canvas = useCanvas();
  if (!canvas) return null;
  return (
    <ResourceEditingProvider resource={canvas}>
      <div className="flex flex-col gap-7">
        <div>
          <SimpleFieldLabel>Slide title</SimpleFieldLabel>
          <div className="mt-2">
            <LanguageMapEditor dispatchType="label" disableMultiline disallowHTML />
          </div>
        </div>
        <HtmlPaintingEditors />
        <div>
          <SimpleFieldLabel>Slide summary</SimpleFieldLabel>
          <div className="mt-2">
            <ExhibitionHtmlSummaryEditor resource={canvas} />
          </div>
        </div>
        <ExhibitionRequiredStatementEditor />
        <ExhibitionTextMetadata />
      </div>
    </ResourceEditingProvider>
  );
}

function SimpleFieldLabel({ children }: { children: ReactNode }) {
  return <div className="exhibition-workbench-muted text-sm font-semibold">{children}</div>;
}
