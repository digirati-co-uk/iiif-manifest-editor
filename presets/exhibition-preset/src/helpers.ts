import { layoutBehaviors } from "./right-panels/slide-behavior-transforms";
import type { Vault } from "@iiif/helpers/vault";
import type { CanvasNormalized } from "@iiif/presentation-3-normalized";

const heightMap = {
  "h-1": "lg:min-h-[100px] row-span-1",
  "h-2": "lg:min-h-[200px] row-span-2",
  "h-3": "lg:min-h-[300px] row-span-3",
  "h-4": "lg:min-h-[400px] row-span-4",
  "h-5": "lg:min-h-[500px] row-span-5",
  "h-6": "lg:min-h-[600px] row-span-6",
  "h-7": "lg:min-h-[700px] row-span-7",
  "h-8": "lg:min-h-[800px] row-span-8",
  "h-9": "lg:min-h-[900px] row-span-9",
  "h-10": "lg:min-h-[1000px] row-span-10",
  "h-11": "lg:min-h-[1100px] row-span-11",
  "h-12": "lg:min-h-[1200px] row-span-12",
};
const previewHeightMap = {
  "h-1": "lg:min-h-[25px] row-span-1",
  "h-2": "lg:min-h-[50px] row-span-2",
  "h-3": "lg:min-h-[75px] row-span-3",
  "h-4": "lg:min-h-[100px] row-span-4",
  "h-5": "lg:min-h-[125px] row-span-5",
  "h-6": "lg:min-h-[150px] row-span-6",
  "h-7": "lg:min-h-[175px] row-span-7",
  "h-8": "lg:min-h-[200px] row-span-8",
  "h-9": "lg:min-h-[225px] row-span-9",
  "h-10": "lg:min-h-[250px] row-span-10",
  "h-11": "lg:min-h-[275px] row-span-11",
  "h-12": "lg:min-h-[300px] row-span-12",
};

const widthMap = {
  "w-1": "col-span-1",
  "w-2": "col-span-2",
  "w-3": "col-span-3",
  "w-4": "col-span-4",
  "w-5": "col-span-5",
  "w-6": "col-span-6",
  "w-7": "col-span-7",
  "w-8": "col-span-8",
  "w-9": "col-span-9",
  "w-10": "col-span-10",
  "w-11": "col-span-11",
  "w-12": "col-span-12",
};

export function getHeightWidthRatio(behavior?: string[]) {
  const { isLeft, isRight, isBottom } = getGridStats(behavior);
  const h = behavior?.find((a) => a.includes("h-")) as keyof typeof heightMap;
  const w = behavior?.find((a) => a.includes("w-")) as keyof typeof widthMap;

  if (!h || !w) {
    return { h: 0, w: 0, ratio: 1 };
  }

  const ret = {
    h: Number.parseInt(h.split("-")[1]!),
    w: Number.parseInt(w.split("-")[1]!),
    ratio: 1,
  };

  // If left or right - the ratio is 2/3s.
  if (isLeft || isRight) {
    ret.w *= 2 / 3;
  }
  if (isBottom) {
    ret.h *= 2 / 3;
  }

  if (ret.h && ret.w) {
    ret.ratio = ret.w / ret.h;
  }
  return ret;
}

export function getClassName(b?: string[], firstInfo = false, preview = true) {
  if (!b || b.length === 0) {
    b = ["h-8", "w-8", "image"];
  }
  let h = b.find((a) => a.includes("h-")) as keyof typeof heightMap;
  const w = b.find((a) => a.includes("w-")) as keyof typeof widthMap;
  const classNames = [];

  if (firstInfo && h === "h-4") {
    h = "h-8";
  }
  classNames.push(preview ? previewHeightMap[h] : heightMap[h]);
  classNames.push(widthMap[w]);
  return classNames.join(" ");
}

export function getGridStats(behavior?: string[]) {
  const isRight = behavior?.includes("right");
  const isLeft = behavior?.includes("left");
  const isBottom = behavior?.includes("bottom");
  const isTop = behavior?.includes("top");
  const isImage = behavior?.includes("image") || (!isLeft && !isRight && !isBottom && !isTop);
  const isInfo = behavior?.includes("info");

  return {
    isRight,
    isLeft,
    isBottom,
    isTop,
    isInfo,
    isImage,
  };
}

export function isEditableExhibitionCanvas(resource: { id: string; type: string }, vault: Vault) {
  const full = vault.get(resource);

  return full?.type === "Canvas";
}

/**
 * Returns true if the canvas is a textual-content (info-box) canvas.
 * Safe to call from EditorDefinition.supports.custom — won't throw.
 */
export function isInfoBoxCanvas(resource: { source?: { id?: string; type?: string } }, vault: Vault): boolean {
  const sourceId = resource.source?.id;
  const sourceType = resource.source?.type;
  if (!sourceId || !sourceType) return false;
  try {
    const canvas = vault.get({ id: sourceId, type: sourceType }) as any;
    const behavior: string[] = canvas?.behavior || [];
    return behavior.includes("info");
  } catch {
    return false;
  }
}

export function isVideoCanvas(resource: { source?: { id?: string; type?: string } }, vault: Vault): boolean {
  const sourceId = resource.source?.id;
  const sourceType = resource.source?.type;
  if (!sourceId || !sourceType) return false;

  try {
    const canvas = vault.get({ id: sourceId, type: sourceType }) as any;
    const pageRefs = Array.isArray(canvas?.items) ? canvas.items : [];

    for (const pageRef of pageRefs) {
      const page = vault.get(pageRef as any, { skipSelfReturn: false } as any) as any;
      const annotations = Array.isArray(page?.items) ? page.items : [];

      for (const annotationRef of annotations) {
        const annotation = vault.get(annotationRef as any, { skipSelfReturn: false } as any) as any;
        const body = Array.isArray(annotation?.body) ? annotation.body[0] : annotation?.body;
        const resource = body?.id ? vault.get(body as any, { skipSelfReturn: false } as any) || body : body;
        const source = resource?.type === "SpecificResource" ? resource.source : resource;
        const services = Array.isArray(source?.service) ? source.service : source?.service ? [source.service] : [];

        if (
          source?.type === "Video" ||
          services.some((service: any) => service?.profile === "https://www.youtube.com")
        ) {
          return true;
        }
      }
    }
  } catch {
    return false;
  }

  return false;
}

export function isExhibitionItem(canvas: CanvasNormalized | undefined) {
  if (!canvas) return false;

  const behaviors = canvas.behavior || [];
  if (behaviors.some((item) => layoutBehaviors.has(item) || item === "multi-image") || behaviors.includes("info") || behaviors.includes("splash")) {
    return true;
  }

  for (const behavior of behaviors) {
    if (behavior.startsWith("w-") || behavior.startsWith("h-")) {
      return true;
    }
  }

  return false;
}

/** Keep the chosen grid width unless a portrait canvas would need more than twelve rows. */
export function fitCanvasGridBehavior(behavior: string[], width: number, height: number) {
  if (!(width > 0 && height > 0 && Number.isFinite(width / height))) return behavior;
  const { isLeft, isRight, isBottom } = getGridStats(behavior);
  const currentWidth = Number(behavior.find((value) => /^w-([1-9]|1[0-2])$/.test(value))?.slice(2)) || 12;
  const widthFactor = isLeft || isRight ? 2 / 3 : 1;
  const heightFactor = isBottom ? 2 / 3 : 1;
  const ratio = width / height;
  const neededHeight = (currentWidth * widthFactor) / (ratio * heightFactor);
  const nextWidth =
    neededHeight > 12
      ? Math.max(1, Math.min(currentWidth, Math.round((12 * ratio * heightFactor) / widthFactor)))
      : currentWidth;
  const nextHeight = Math.max(1, Math.min(12, Math.round((nextWidth * widthFactor) / (ratio * heightFactor))));
  return [...behavior.filter((value) => !/^[wh]-\d+$/.test(value)), `w-${nextWidth}`, `h-${nextHeight}`];
}
