import { create } from "zustand";

/** Asks the canvas editor to select a painting image, as if it had been clicked there. */
export const useCanvasImageSelection = create<{
  annotationId: string | null;
  request: (annotationId: string) => void;
  clear: () => void;
}>((set) => ({
  annotationId: null,
  request: (annotationId) => set({ annotationId }),
  clear: () => set({ annotationId: null }),
}));
