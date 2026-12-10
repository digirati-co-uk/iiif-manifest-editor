import { ActionButton, DeleteIcon, EditTextIcon } from "@manifest-editor/components";
import type { InternationalString } from "@iiif/presentation-3";
import { useConfig, useGenericEditor, useLayoutActions } from "@manifest-editor/shell";
import { useRef, useState } from "react";
import { useAnnotation, useAnnotationPage, useCanvas, useVault } from "react-iiif-vault";
import { CheckIcon } from "../icons/CheckIcon";
import { normalizeSummaryForSave, toLanguageMap } from "../right-panels/summary-html";
import { useSlideshowContentPositioning, useSlideshowWorkbenchState } from "../slideshow-content-positioning";
import { TourStepLabelSummaryForm, TourStepLabelSummaryPreview, TourStepLanguageSelect } from "./TourStepHtmlForm";
import { TourStepSideControl } from "./TourStepSideControl";

export function TourPaintingAnnotationEditor({
  editAlignment = false,
  originalAnnotationId,
  highlightProps,
  index = 0,
  tourStyle = "linear",
  useSlideshowWorkbench = false,
}: {
  editAlignment?: boolean;
  originalAnnotationId?: string;
  highlightProps: any;
  index?: number;
  tourStyle?: "linear" | "non-linear";
  useSlideshowWorkbench?: boolean;
}) {
  const page = useAnnotationPage();
  const pageEditor = useGenericEditor(page);
  const annotation = useAnnotation();
  const canvas = useCanvas();
  const vault = useVault();
  const { edit } = useLayoutActions();
  const {
    i18n: { advancedLanguageMode, availableLanguages, defaultLanguage: configuredLanguage },
  } = useConfig();
  const [isOpen, setIsOpen] = useState(false);
  const defaultLanguage = configuredLanguage || "en";
  const label = toLanguageMap(annotation?.label);
  const summary = toLanguageMap(annotation?.summary);
  const existingLanguages = [...Object.keys(label), ...Object.keys(summary)];
  const primaryLanguage = getPrimaryLanguage({ ...summary, ...label }, defaultLanguage);
  const [language, setLanguage] = useState(primaryLanguage);
  const labelLanguage = advancedLanguageMode ? language : getPrimaryLanguage(label, defaultLanguage);
  const summaryLanguage = advancedLanguageMode ? language : getPrimaryLanguage(summary, defaultLanguage);
  const labelDraft = useRef<InternationalString>({});
  const summaryDraft = useRef<InternationalString>({});
  const selectTourStep = useSlideshowContentPositioning((state) => state.selectTourStep);
  const startTourStepRepositioning = useSlideshowContentPositioning((state) => state.startTourStepRepositioning);
  const requestWorkbenchTab = useSlideshowWorkbenchState((state) => state.requestTab);
  const setShowTourSteps = useSlideshowWorkbenchState((state) => state.setShowTourSteps);
  const paintingPage = canvas?.items?.[0];
  const annotationIndex =
    paintingPage?.id && annotation?.id
      ? (vault.get(paintingPage as any)?.items || []).findIndex((item: any) => item.id === annotation.id)
      : -1;

  const deleteAnnotation = () => {
    if (originalAnnotationId && confirm("Are you sure you want to delete this annotation?")) {
      // Delete the original annotation.
      const index = pageEditor.structural.items
        .getWithoutTracking()
        .findIndex((item) => item.id === originalAnnotationId);
      pageEditor.structural.items.deleteAtIndex(index);
    }
  };
  const showInSlideshowWorkbench = () => {
    if (originalAnnotationId) {
      selectTourStep(originalAnnotationId);
    }

    if (!useSlideshowWorkbench || !originalAnnotationId) {
      return false;
    }

    setShowTourSteps(true);
    startTourStepRepositioning(originalAnnotationId);
    requestWorkbenchTab("tour");
    return true;
  };
  const saveStepText = () => {
    if (!annotation) return;
    const ref = { id: annotation.id, type: "Annotation" } as const;
    vault.batch(() => {
      if (Object.keys(labelDraft.current).length) {
        vault.modifyEntityField(ref, "label", { ...label, ...labelDraft.current });
      }
      if (Object.keys(summaryDraft.current).length) {
        vault.modifyEntityField(ref, "summary", { ...summary, ...summaryDraft.current });
      }
    });
  };

  return (
    <div
      {...highlightProps}
      className={`exhibition-tour-step-card border shadow-sm rounded bg-white relative ${
        tourStyle === "non-linear" ? "border-gray-900 hover:border-black" : "border-gray-300 hover:border-me-500"
      }`}
      onClick={showInSlideshowWorkbench}
    >
      <div
        className="absolute right-3 top-3 z-10 rounded-full px-2 py-1 text-xs font-semibold"
        style={{ backgroundColor: "#f5f5f5", color: "#b84c74" }}
      >
        {tourStyle === "non-linear" ? `Point ${index + 1}` : `Step ${index + 1}`}
      </div>
      <div className="flex gap-2 mb-2 p-3">
        <div className="flex-1 min-w-0">
          {isOpen ? (
            <div className="flex flex-col gap-3">
              {advancedLanguageMode ? (
                <TourStepLanguageSelect
                  language={language}
                  languages={[defaultLanguage, ...availableLanguages, ...existingLanguages]}
                  onChange={setLanguage}
                />
              ) : null}
              <TourStepLabelSummaryForm
                key={language}
                label={labelDraft.current[labelLanguage]?.[0] ?? label[labelLanguage]?.[0] ?? ""}
                summary={summaryDraft.current[summaryLanguage]?.[0] ?? summary[summaryLanguage]?.[0] ?? ""}
                onChange={({ label: nextLabel, summary: nextSummary }, field) => {
                  if (field === "label") {
                    labelDraft.current[labelLanguage] = [nextLabel, ...(label[labelLanguage]?.slice(1) || [])];
                  } else {
                    const normalized = normalizeSummaryForSave({ [summaryLanguage]: [nextSummary] });
                    summaryDraft.current[summaryLanguage] = [
                      normalized[summaryLanguage]?.[0] ?? "",
                      ...(summary[summaryLanguage]?.slice(1) || []),
                    ];
                  }
                }}
              />
            </div>
          ) : (
            <TourStepLabelSummaryPreview
              label={label[getPrimaryLanguage(label, defaultLanguage)]?.[0] || ""}
              summary={summary[getPrimaryLanguage(summary, defaultLanguage)]?.[0] || ""}
            />
          )}
        </div>
      </div>

      <div className="flex gap-2 p-2" onClick={(e) => e.stopPropagation()}>
        {isOpen ? (
          <ActionButton
            primary
            onPress={() => {
              saveStepText();
              setIsOpen(false);
            }}
          >
            <CheckIcon /> Finish editing
          </ActionButton>
        ) : (
          <ActionButton
            onPress={() => {
              labelDraft.current = {};
              summaryDraft.current = {};
              setLanguage(primaryLanguage);
              setIsOpen(true);
            }}
          >
            <EditTextIcon /> Edit
          </ActionButton>
        )}

        <ActionButton className="gap-2 flex" onPress={() => deleteAnnotation()}>
          <DeleteIcon /> Delete
        </ActionButton>

        <ActionButton
          onPress={() => {
            if (showInSlideshowWorkbench()) {
              return;
            }

            if (!annotation) {
              return;
            }

            edit(
              { id: annotation.id, type: "Annotation" },
              paintingPage
                ? {
                    parent: paintingPage,
                    property: "items",
                    index: annotationIndex,
                  }
                : undefined,
              { forceOpen: true }
            );
          }}
        >
          Edit annotation
        </ActionButton>

        {editAlignment ? (
          <div className="ml-auto flex items-center">
            <TourStepSideControl annotation={annotation} />
          </div>
        ) : null}
      </div>
      {tourStyle === "linear" ? <div className="absolute -bottom-5 left-5 h-5 border-l-2 border-gray-300 w-0" /> : null}
    </div>
  );
}

function getPrimaryLanguage(value: InternationalString, defaultLanguage: string) {
  return [defaultLanguage, "en", ...Object.keys(value)].find((code) => value[code]?.[0]) || defaultLanguage;
}
