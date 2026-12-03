import type { Vault } from "@iiif/helpers/vault";
import { isAudioCanvas } from "../audio-slide";
import { isVideoCanvas } from "../helpers";
import { getTourStepAnnotations } from "../slideshow-content-positioning";
import {
  floatingBehaviorOptions,
  getFloatingBehavior,
  hasFloatingBehavior,
} from "../components/FloatingPositionPicker";
import {
  buildLayoutPresetBehaviors,
  getBehaviorWidth,
  getDerivedHeight,
  getExhibitionTemplateControls,
  getLayoutPreset,
  hasScrollBehavior,
  injectTextPlaceholders,
  textualWidthOptions,
  updateFloatingBehavior,
} from "../right-panels/SlideBehaviours";
import { isOpeningSplashCanvas } from "../right-panels/opening-splash";

export type CanvasOptionGroup = {
  id: "placement" | "floating" | "width";
  label: string;
  options: { id: string; label: string; selected: boolean }[];
};

type TemplateType = "slideshow" | "scroll" | "fullpage";

/** Display settings worth offering on a canvas in the preview: only those that change what this layout shows. */
export function getCanvasOptions(
  vault: Vault,
  canvas: any,
  manifestItems: any[],
  templateType: TemplateType
): CanvasOptionGroup[] {
  if (
    !canvas ||
    isAudioCanvas(vault, canvas) ||
    isVideoCanvas({ source: { id: canvas.id, type: "Canvas" } } as any, vault)
  )
    return [];
  if (isOpeningSplashCanvas(canvas, manifestItems as any)) return [];

  const behavior: string[] = canvas.behavior || [];
  const isText = behavior.includes("info");
  const hasTourSteps = getTourStepAnnotations(vault, canvas).length > 0;
  const controls = getExhibitionTemplateControls(
    templateType,
    hasScrollBehavior(behavior),
    hasTourSteps,
    behavior.includes("splash"),
    !isText
  );
  const groups: CanvasOptionGroup[] = [];

  if (!isText && controls.isSlideshow && hasFloatingBehavior(behavior)) {
    const current = getFloatingBehavior(behavior);
    groups.push({
      id: "floating",
      label: "Text overlay position",
      options: floatingBehaviorOptions.map((option) => ({
        id: option.value,
        label: option.label,
        selected: option.value === current,
      })),
    });
  } else if (!isText && controls.layoutOptions.length) {
    const current = getLayoutPreset(behavior);
    groups.push({
      id: "placement",
      label: "Text placement",
      options: controls.layoutOptions.map((option) => ({
        id: option.value,
        label: option.label,
        selected: option.value === current,
      })),
    });
  }

  if (controls.showGridSizing) {
    const width = getBehaviorWidth(behavior) || 12;
    const current = width <= 4 ? 4 : width <= 6 ? 6 : width <= 8 ? 8 : 12;
    groups.push({
      id: "width",
      label: "Width",
      options: textualWidthOptions.map((option) => ({
        id: String(option.value),
        label: option.label,
        selected: option.value === current,
      })),
    });
  }

  return groups;
}

/** Applies a choice made in the preview, in the same way as the sidebar. Ignores anything that was not offered. */
export function applyCanvasOption(
  vault: Vault,
  canvas: any,
  manifestItems: any[],
  templateType: TemplateType,
  groupId: string,
  optionId: string
) {
  const group = getCanvasOptions(vault, canvas, manifestItems, templateType).find((item) => item.id === groupId);
  if (!group?.options.some((option) => option.id === optionId)) return false;

  const behavior: string[] = canvas.behavior || [];
  const dimensions = { width: canvas.width, height: canvas.height };
  let next = behavior;

  if (group.id === "placement") {
    next = buildLayoutPresetBehaviors(behavior, optionId as any, dimensions);
  } else if (group.id === "floating") {
    next = updateFloatingBehavior(behavior, optionId as any);
  } else {
    const width = Number(optionId) as 4 | 6 | 8 | 12;
    const height = behavior.includes("info")
      ? behavior.find((item) => item.startsWith("h-")) || "h-4"
      : `h-${getDerivedHeight({ canvasWidth: canvas.width, canvasHeight: canvas.height, layoutPreset: getLayoutPreset(behavior), displayWidth: width })}`;
    next = [...behavior.filter((item) => !item.startsWith("w-") && !item.startsWith("h-")), `w-${width}`, height];
  }

  vault.modifyEntityField({ id: canvas.id, type: "Canvas" }, "behavior", next);
  if (group.id === "placement") injectTextPlaceholders(vault as any, canvas, optionId as any);
  return true;
}
