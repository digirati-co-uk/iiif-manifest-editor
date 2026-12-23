export const OCR_ROUTING_PROFILES = {
  budget: "Budget",
  balanced: "Balanced",
  quality: "Quality",
} as const;

export type OcrRoutingProfile = keyof typeof OCR_ROUTING_PROFILES;
export type OcrClassifierModel = OcrRoutingProfile | "legacy";

export const DEFAULT_OCR_ROUTING_PROFILE: OcrRoutingProfile = "balanced";

export function isOcrRoutingProfile(value: unknown): value is OcrRoutingProfile {
  return typeof value === "string" && Object.hasOwn(OCR_ROUTING_PROFILES, value);
}
