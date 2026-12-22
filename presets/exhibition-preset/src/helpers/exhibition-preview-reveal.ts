import { create } from "zustand";

type CenterRequest = { canvasId: string; bodyId?: string; language?: string };

/** Asks the canvas editor to switch to editing, for editors that keep their own Edit and Preview state. */
export const useExhibitionCenterRequest = create<{
  request: CenterRequest | null;
  open: (request: CenterRequest) => void;
  clear: () => void;
}>((set) => ({
  request: null,
  open: (request) => set({ request }),
  clear: () => set({ request: null }),
}));
