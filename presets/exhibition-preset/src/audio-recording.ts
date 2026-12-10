import { entityActions, mappingActions } from "@iiif/helpers/vault/actions";
import type { Vault } from "@iiif/helpers/vault";
import type { AnnotationNormalized } from "@iiif/presentation-3-normalized";
import { audioFormat } from "./audio-slide";
import { getCanvasSound } from "./audio-waveform-baking";

function parseClipTime(value: string) {
  if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return Number(value);
  if (/^\d+:[0-5]\d:[0-5]\d(?:\.\d+)?$/.test(value)) {
    const [hours = 0, minutes = 0, seconds = 0] = value.split(":").map(Number);
    return hours * 3600 + minutes * 60 + seconds;
  }
  return NaN;
}

function validateClip(selector: unknown, duration: number): boolean {
  if (Array.isArray(selector)) return selector.map((part) => validateClip(part, duration)).some(Boolean);
  if (selector && typeof selector === "object") {
    if ("selector" in selector) return validateClip(selector.selector, duration);
    if ("value" in selector) return validateClip(selector.value, duration);
    if ("id" in selector) return validateClip(selector.id, duration);
  }
  if (typeof selector !== "string") return false;
  const time = /(?:^|[#&])t=([^&]*)/.exec(selector)?.[1];
  if (time === undefined) return false;
  const [from, to, ...extra] = time.replace(/^npt:/, "").split(",");
  const start = from ? parseClipTime(from) : 0;
  const end = to ? parseClipTime(to) : duration;
  if (extra.length || !Number.isFinite(start) || !Number.isFinite(end) || start >= end || end > duration) {
    throw new Error("The selected audio clip does not fit within the replacement recording.");
  }
  return true;
}

/** Change the recording without touching its artwork or the annotation target. */
export function replaceAudioRecording(vault: Vault, canvasId: string, url: string, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0)
    throw new Error("Load a recording with a finite duration before replacing it.");
  const next = new URL(url.trim());
  if (!["http:", "https:"].includes(next.protocol)) throw new Error("Use an HTTP or HTTPS audio URL.");
  const canvas = vault.get({ id: canvasId, type: "Canvas" });
  const sound = getCanvasSound(vault, canvas);
  if (!canvas || !sound) throw new Error("The slide has no recording to replace.");
  if (sound.id === next.href) return;
  const existing = vault.get(next.href);
  if (existing && existing.type !== "Sound") {
    throw new Error("This URL already identifies a different resource in the exhibition.");
  }

  type Body =
    | AnnotationNormalized["body"][number]
    | {
        type: "SpecificResource";
        source: AnnotationNormalized["body"][number];
        selector?: unknown;
      };
  const updates: { annotation: AnnotationNormalized; body: Body[] }[] = [];
  const replacementRef = { id: next.href, type: "ContentResource" } as const;
  let hasClip = false;
  for (const page of canvas.items) {
    for (const reference of vault.get(page)?.items || []) {
      const annotation = vault.get(reference);
      if (!annotation) continue;
      let changed = false;
      const body = (annotation.body as Body[]).map((value) => {
        if (!value) return value;
        if (value.type === "SpecificResource" && value.source?.id === sound.id) {
          hasClip = validateClip(value.selector, duration) || hasClip;
          changed = true;
          return { ...value, source: replacementRef };
        }
        if ("id" in value && value.id === sound.id) {
          changed = true;
          return replacementRef;
        }
        return value;
      });
      if (changed) updates.push({ annotation, body });
    }
  }
  // A selected time segment keeps its canvas timing; otherwise the canvas spans the new file.
  const canvasDuration = hasClip && canvas.duration ? canvas.duration : duration;
  for (const { annotation } of updates) validateClip(annotation.target, canvasDuration);
  const keepLink = (reference: any) => {
    const link = vault.get(reference) || reference;
    const profiles = Array.isArray(link?.profile) ? link.profile : [link?.profile];
    return (
      !profiles.some((profile: unknown) => typeof profile === "string" && /waveform/i.test(profile)) &&
      !/(?:\.dat|(?:peaks|waveform)\.json)(?:[?#]|$)/i.test(link?.id || "")
    );
  };
  vault.batch((batch) => {
    if (!existing) {
      const replacement = {
        ...sound,
        id: next.href,
        format: audioFormat(next.href),
        duration,
        service: [],
        thumbnail: [],
        seeAlso: (sound.seeAlso || []).filter(keepLink),
        rendering: (sound.rendering || []).filter(keepLink),
      };
      batch.dispatch(
        entityActions.importEntities({ entities: { ContentResource: { [replacement.id]: replacement } } } as any)
      );
      batch.dispatch(mappingActions.addMapping({ id: replacement.id, type: "ContentResource" }));
    }
    for (const { annotation, body } of updates) {
      batch.modifyEntityField(annotation, "body", body as AnnotationNormalized["body"]);
    }
    batch.modifyEntityField(canvas, "duration", canvasDuration);
    batch.modifyEntityField(canvas, "seeAlso", (canvas.seeAlso || []).filter(keepLink));
    batch.modifyEntityField(canvas, "rendering", (canvas.rendering || []).filter(keepLink));
  });
}

/** Read metadata before changing the manifest, so cancellation never leaves an incomplete slide. */
export function probeAudioDuration(url: string, signal: AbortSignal): Promise<number> {
  const parsed = new URL(url.trim());
  if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Use an HTTP or HTTPS audio URL.");
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    const cleanup = () => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute("src");
      audio.load();
    };
    const fail = (error: Error) => {
      cleanup();
      reject(error);
    };
    const abort = () => fail(new DOMException("Cancelled", "AbortError"));
    const timeout = setTimeout(
      () => fail(new Error("The recording took too long to load. Check the URL and try again.")),
      30000
    );
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      if (!Number.isFinite(duration) || duration <= 0) {
        fail(new Error("The recording has no finite duration. Choose a direct audio-file URL."));
        return;
      }
      cleanup();
      resolve(duration);
    };
    audio.onerror = () => fail(new Error("The recording could not be loaded. Check the audio URL and try again."));
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    audio.src = parsed.href;
  });
}
