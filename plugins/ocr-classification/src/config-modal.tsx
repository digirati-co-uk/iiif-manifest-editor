import { Modal } from "@manifest-editor/components";
import type { BackgroundActionRunContext } from "@manifest-editor/shell";
import { useEffect, useState } from "react";
import {
  DEFAULT_OCR_ROUTING_PROFILE,
  isOcrRoutingProfile,
  OCR_ROUTING_PROFILES,
  type OcrRoutingProfile,
} from "./model-profile";

const configEvent = "@manifest-editor/ocr-classification:config";

type ProfileRequest = {
  vault: BackgroundActionRunContext["vault"];
  signal: AbortSignal;
  resolve: (profile: OcrRoutingProfile | false) => void;
};

export function requestOcrRoutingProfile({ vault, signal }: BackgroundActionRunContext) {
  return new Promise<OcrRoutingProfile | false>((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }

    if (typeof window === "undefined") {
      resolve(DEFAULT_OCR_ROUTING_PROFILE);
      return;
    }

    const finish = (profile: OcrRoutingProfile | false) => {
      signal.removeEventListener("abort", abort);
      resolve(profile);
    };
    const abort = () => finish(false);
    signal.addEventListener("abort", abort, { once: true });

    const event = new CustomEvent<ProfileRequest>(configEvent, {
      cancelable: true,
      detail: { vault, signal, resolve: finish },
    });
    // Use the default when callers run the action outside the editor UI.
    if (window.dispatchEvent(event)) {
      finish(DEFAULT_OCR_ROUTING_PROFILE);
    }
  });
}

export function OcrClassificationConfig({ vault }: { vault: ProfileRequest["vault"] }) {
  const [request, setRequest] = useState<ProfileRequest | null>(null);
  const [profile, setProfile] = useState(DEFAULT_OCR_ROUTING_PROFILE);

  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<ProfileRequest>).detail;
      if (!event.defaultPrevented && detail?.vault === vault) {
        event.preventDefault();
        setProfile(DEFAULT_OCR_ROUTING_PROFILE);
        setRequest(detail);
      }
    };

    window.addEventListener(configEvent, listener);
    return () => window.removeEventListener(configEvent, listener);
  }, [vault]);

  useEffect(() => {
    if (!request) {
      return;
    }

    const abort = () => setRequest(null);
    if (request.signal.aborted) {
      abort();
    }
    request.signal.addEventListener("abort", abort, { once: true });
    return () => {
      request.signal.removeEventListener("abort", abort);
      request.resolve(false);
    };
  }, [request]);

  if (!request) {
    return null;
  }

  const close = (value: OcrRoutingProfile | false) => {
    request.resolve(value);
    setRequest(null);
  };

  return (
    <Modal
      title="Classify OCR difficulty"
      className="max-w-md"
      onClose={() => close(false)}
      actions={
        <div className="flex gap-2">
          <button
            type="button"
            className="rounded border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-700"
            onClick={() => close(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded border border-me-primary-500 bg-me-primary-500 px-3 py-2 text-sm text-white"
            onClick={() => close(profile)}
          >
            Classify canvases
          </button>
        </div>
      }
    >
      <div className="grid gap-2 p-4 text-sm text-zinc-700">
        <label className="grid gap-1">
          <span className="font-medium text-zinc-900">OCR routing profile</span>
          <select
            className="rounded border border-zinc-300 bg-white p-2"
            value={profile}
            onChange={(event) => {
              const value = event.target.value;
              if (isOcrRoutingProfile(value)) {
                setProfile(value);
              }
            }}
          >
            {Object.entries(OCR_ROUTING_PROFILES).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <p>Budget favors OCR Easy. Quality favors the higher OCR tiers.</p>
      </div>
    </Modal>
  );
}
