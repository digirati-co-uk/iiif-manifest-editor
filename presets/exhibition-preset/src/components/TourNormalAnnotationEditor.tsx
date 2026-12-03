import { ActionButton, DeleteIcon, EditTextIcon } from "@manifest-editor/components";
import { useAnnotationEditor } from "@manifest-editor/editors";
import { useConfig, useInlineCreator } from "@manifest-editor/shell";
import { useRef, useState } from "react";
import { useAnnotation, useVault } from "react-iiif-vault";
import { CheckIcon } from "../icons/CheckIcon";
import { useSlideshowContentPositioning, useSlideshowWorkbenchState } from "../slideshow-content-positioning";
import { TourStepHtmlForm, TourStepHtmlPreview, TourStepLanguageSelect } from "./TourStepHtmlForm";
import { TourStepBorderPicker } from "./TourStepBorderPicker";
import { TourStepSideControl } from "./TourStepSideControl";

export function TourNormalAnnotationEditor({
  editAlignment = false,
  highlightProps,
  index = 0,
  tourStyle = "linear",
  useSlideshowWorkbench = false,
}: {
  editAlignment?: boolean;
  highlightProps: any;
  index?: number;
  tourStyle?: "linear" | "non-linear";
  useSlideshowWorkbench?: boolean;
}) {
  const annotation = useAnnotation();
  const vault = useVault();
  const creator = useInlineCreator();
  const {
    i18n: { advancedLanguageMode, availableLanguages, defaultLanguage: configuredLanguage },
  } = useConfig();
  const defaultLanguage = configuredLanguage || "en";
  const bodies = getTextualBodies(annotation?.body || [], vault);
  const primaryBody = bodies[0];
  const primaryLanguage = primaryBody?.language || defaultLanguage;
  const [language, setLanguage] = useState(primaryLanguage);
  const selectedBody = advancedLanguageMode
    ? bodies.find((body) => (body.language || defaultLanguage) === language)
    : primaryBody;
  const drafts = useRef(new Map<string, string>());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const startTourStepRepositioning = useSlideshowContentPositioning((state) => state.startTourStepRepositioning);
  const selectTourStep = useSlideshowContentPositioning((state) => state.selectTourStep);
  const requestWorkbenchTab = useSlideshowWorkbenchState((state) => state.requestTab);
  const setShowTourSteps = useSlideshowWorkbenchState((state) => state.setShowTourSteps);

  const { target, isPending, cancelRequest, busy, requestAnnotationFromTarget, deleteAnnotation } =
    useAnnotationEditor();
  const invalidRegion = !target;

  const [isOpen, setIsOpen] = useState(false);
  const showInSlideshowWorkbench = () => {
    if (annotation?.id) {
      selectTourStep(annotation.id);
    }

    if (!useSlideshowWorkbench || !annotation?.id) {
      return false;
    }

    setShowTourSteps(true);
    startTourStepRepositioning(annotation.id);
    requestWorkbenchTab("tour");
    return true;
  };

  const saveText = async () => {
    if (!annotation || saving) return;

    setSaving(true);
    setSaveError(false);
    try {
      for (const [code, value] of drafts.current) {
        const body = bodies.find((entry) => (entry.language || defaultLanguage) === code);
        if (body) {
          updateTourStepBody(vault, annotation.id, body, "value", value);
        } else if (value !== "<h2></h2>") {
          await creator.create(
            "@manifest-editor/html-body-creator",
            { language: code, body: value },
            { parent: { resource: { id: annotation.id, type: "Annotation" }, property: "body" } }
          );
          // The viewer matches body languages when a step has more than one body.
          if (primaryBody && !primaryBody.language) {
            updateTourStepBody(vault, annotation.id, primaryBody, "language", defaultLanguage);
          }
        }
        drafts.current.delete(code);
      }
      setIsOpen(false);
      if (isPending) cancelRequest();
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  // This is an annotation within a page.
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
      <div className="relative">
        {invalidRegion ? (
          <div className="mx-3 mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Invalid region. Select Edit to draw a new region.
          </div>
        ) : null}
        {isOpen ? (
          <div className="p-3">
            {advancedLanguageMode ? (
              <TourStepLanguageSelect
                language={language}
                languages={[
                  defaultLanguage,
                  ...availableLanguages,
                  ...bodies.map((body) => body.language || defaultLanguage),
                ]}
                onChange={setLanguage}
              />
            ) : null}
            <TourStepHtmlForm
              key={language}
              value={drafts.current.get(language) ?? selectedBody?.resource?.value ?? ""}
              onChange={(nextValue) => drafts.current.set(language, nextValue)}
            />
            {saveError ? (
              <p role="alert" className="mt-2 text-sm text-red-700">
                Could not save tour step text. Try again.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="px-3 pt-3">
            <TourStepHtmlPreview value={primaryBody?.resource?.value || ""} />
          </div>
        )}
      </div>
      <div className="flex gap-2 p-2" onClick={(e) => e.stopPropagation()}>
        {isOpen && isPending ? (
          <>
            <ActionButton primary isDisabled={saving} onPress={saveText}>
              <CheckIcon /> Finish editing
            </ActionButton>
          </>
        ) : (
          <ActionButton
            isDisabled={busy}
            onPress={() => {
              if (useSlideshowWorkbench && annotation?.id) {
                setShowTourSteps(true);
                startTourStepRepositioning(annotation.id);
                requestWorkbenchTab("tour");
              }

              drafts.current.clear();
              setLanguage(primaryLanguage);
              setSaveError(false);
              setIsOpen(true);
              requestAnnotationFromTarget().then(() => {
                setIsOpen(false);
              });
            }}
          >
            <EditTextIcon /> Edit
          </ActionButton>
        )}
        <ActionButton className="gap-2 flex" isDisabled={saving} onPress={() => deleteAnnotation()}>
          <DeleteIcon /> Delete
        </ActionButton>
        <div className="ml-auto flex items-center gap-2">
          {editAlignment ? <TourStepSideControl annotation={annotation} /> : null}
          <TourStepBorderPicker />
        </div>
      </div>
      {tourStyle === "linear" ? <div className="absolute -bottom-5 left-5 h-5 border-l-2 border-gray-300 w-0" /> : null}
    </div>
  );
}

function getTextualBodies(
  bodies: any[],
  vault: any
): { ref: any; resource: any; bodyIndex: number; language?: string }[] {
  return bodies.flatMap((body, bodyIndex) => {
    const resource = resolveBody(body, vault);
    if (resource?.type === "TextualBody" || resource?.type === "Text" || resource?.format === "text/html") {
      return [
        {
          ref: body?.id ? { id: body.id, type: "ContentResource" } : null,
          resource,
          bodyIndex,
          language: Array.isArray(resource.language) ? resource.language[0] : resource.language,
        },
      ];
    }
    return [];
  });
}

function resolveBody(body: any, vault: any) {
  if (!body?.id || body.value) return body;
  return vault.get(body as any, { skipSelfReturn: false } as any) || body;
}

function updateTourStepBody(
  vault: any,
  annotationId: string,
  body: ReturnType<typeof getTextualBodies>[number],
  field: "value" | "language",
  value: string
) {
  if (body.ref?.id) {
    vault.modifyEntityField(body.ref, field, value);
    return;
  }

  const annotation = { id: annotationId, type: "Annotation" };
  const bodies = vault.get(annotation)?.body || [];
  vault.modifyEntityField(
    annotation,
    "body",
    bodies.map((entry: object, index: number) => (index === body.bodyIndex ? { ...entry, [field]: value } : entry))
  );
}
