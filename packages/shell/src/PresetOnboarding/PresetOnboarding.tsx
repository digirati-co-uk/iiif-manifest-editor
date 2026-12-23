import { useEditorI18n, useTranslations } from "@manifest-editor/i18n";
import { ActionButton, Modal } from "@manifest-editor/components";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useManifest, useVault } from "react-iiif-vault";
import { useApp, usePresetTemplateSelection } from "../AppContext/AppContext";
import { useAppResource } from "../AppResourceProvider/AppResourceProvider";
import { PreviewButton } from "../PreviewButton/PreviewButton";
import {
  applyPresetTemplateSelection,
  isEmptyUnformattedManifest,
  getConfiguredPresetTemplate,
  resolvePresetTemplateSelection,
} from "./preset-template-selection";

const reopenEvent = "manifest-editor:preset-onboarding:open";
type OpenOnboardingEvent = CustomEvent<{ dismissalKey: string | null; automatic: boolean }>;
const previewHintEvent = "manifest-editor:preset-onboarding:preview-hint";

function isDismissed(key: string) {
  return typeof window !== "undefined" && window.localStorage.getItem(key) === "true";
}

function setDismissed(key: string) {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(key, "true");
  }
}

export function getPresetOnboardingDismissalKey(
  onboarding: { id: string; mode: "global" | "per-resource" },
  resource?: { id: string; type: string }
) {
  if (onboarding.mode === "global" || !resource) {
    return `preset-onboarding/${onboarding.id}`;
  }

  return `preset-onboarding/${onboarding.id}/${resource.type}/${resource.id}`;
}

export function useOpenPresetOnboarding({ automatic = false } = {}) {
  const app = useApp();
  const resource = useAppResource();
  const onboarding = app.preset?.onboarding;
  const dismissalKey = onboarding ? getPresetOnboardingDismissalKey(onboarding, resource) : null;

  return useCallback(() => {
    window.dispatchEvent(new CustomEvent(reopenEvent, { detail: { dismissalKey, automatic } }));
  }, [dismissalKey, automatic]);
}

export function PresetOnboardingButton({ className }: { className?: string }) {
  const { resolveMessage } = useEditorI18n();

  const t = useTranslations("shell");

  const app = useApp();
  const onboarding = app.preset?.onboarding;
  const openOnboarding = useOpenPresetOnboarding();

  if (!onboarding) return null;

  return (
    <ActionButton className={className} onPress={openOnboarding}>
      {resolveMessage(onboarding?.openLabelMessage, onboarding.openLabel) || t("onboarding.openGuide")}
    </ActionButton>
  );
}

export function PresetPreviewButton(props: { downloadEnabled?: boolean; fileName?: string }) {
  const { resolveMessage } = useEditorI18n();
  const app = useApp();
  const resource = useAppResource();
  const [hintKey, setHintKey] = useState<string | null>(null);
  const onboarding = app.preset?.onboarding;
  const custom = app.preset?.onboarding?.renderPreviewButton;
  const dismissalKey = onboarding ? getPresetOnboardingDismissalKey(onboarding, resource) : null;
  const showOnboardingPreviewHint = !!dismissalKey && hintKey === dismissalKey;

  useEffect(() => {
    function showHint(event: Event) {
      if ((event as CustomEvent<string>).detail === dismissalKey) setHintKey(dismissalKey);
    }
    window.addEventListener(previewHintEvent, showHint);
    return () => window.removeEventListener(previewHintEvent, showHint);
  }, [dismissalKey]);

  if (custom) {
    return custom({
      i18n: { resolveMessage },
      ...props,
      preview: app.preset?.preview,
      showOnboardingPreviewHint,
      onOnboardingPreviewHintClose: () => {
        if (showOnboardingPreviewHint) {
          setHintKey(null);
        }
      },
    });
  }

  return <PreviewButton {...props} preview={app.preset?.preview} />;
}

export function PresetOnboarding() {
  const { resolveMessage } = useEditorI18n();

  const t = useTranslations("shell");

  const app = useApp();
  const resource = useAppResource();
  const onboarding = app.preset?.onboarding;
  const templateSelection = usePresetTemplateSelection();
  const manifest = useManifest();
  const vault = useVault();
  const manifestBehavior = (manifest?.behavior as string[]) || [];
  const configuredTemplate = getConfiguredPresetTemplate(templateSelection.templates, manifestBehavior);
  const resolvedTemplate = resolvePresetTemplateSelection(
    templateSelection.templates,
    templateSelection.selectedTemplateId,
    manifestBehavior
  );
  const selectedTemplateIdRef = useRef<string | null>(resolvedTemplate?.id || null);
  selectedTemplateIdRef.current = resolvedTemplate?.id || null;
  const dismissalKey = useMemo(
    () => (onboarding ? getPresetOnboardingDismissalKey(onboarding, resource) : null),
    [onboarding, resource]
  );
  const [open, setOpen] = useState(false);
  const [autoOpened, setAutoOpened] = useState(false);

  const emptyManifestEligible = onboarding?.autoOpen === "empty" && manifest?.id === resource.id
    ? isEmptyUnformattedManifest(manifest, templateSelection.templates)
    : null;
  const checkedResource = useRef<string | null>(null);
  useEffect(() => {
    if (!dismissalKey) return;
    if (onboarding?.autoOpen === "empty") {
      // Wait for the initial load. Deleting the last slide must not trigger onboarding.
      if (emptyManifestEligible === null || checkedResource.current === dismissalKey) return;
      checkedResource.current = dismissalKey;
    }
    const shouldOpen = onboarding?.autoOpen !== false && !configuredTemplate && !isDismissed(dismissalKey) &&
      emptyManifestEligible !== false;
    setOpen(shouldOpen);
    setAutoOpened(shouldOpen);
  }, [configuredTemplate, dismissalKey, onboarding?.autoOpen, emptyManifestEligible]);

  useEffect(() => {
    const reopen = (event: Event) => {
      const detail = (event as OpenOnboardingEvent).detail;
      if (detail?.dismissalKey === dismissalKey) {
        setOpen(!!onboarding);
        setAutoOpened(detail.automatic);
      }
    };
    window.addEventListener(reopenEvent, reopen);
    return () => window.removeEventListener(reopenEvent, reopen);
  }, [dismissalKey, onboarding]);

  if (!onboarding || !dismissalKey) return null;

  const dismiss = () => {
    templateSelection.setSelectedTemplateId(
      resolvePresetTemplateSelection(templateSelection.templates, selectedTemplateIdRef.current)?.id || null
    );
    setDismissed(dismissalKey);
    if (autoOpened) {
      window.dispatchEvent(new CustomEvent(previewHintEvent, { detail: dismissalKey }));
    }
    setOpen(false);
    setAutoOpened(false);
  };

  const setSelectedTemplateId = (id: string | null) => {
    selectedTemplateIdRef.current = id;
    templateSelection.setSelectedTemplateId(id);
    const selectedTemplate = templateSelection.templates.find((template) => template.id === id);
    if (!manifest || !selectedTemplate) return;

    const currentBehavior = (manifest.behavior as string[]) || [];
    const behavior = applyPresetTemplateSelection(currentBehavior, selectedTemplate);
    if (
      behavior.length === currentBehavior.length &&
      behavior.every((item, index) => item === currentBehavior[index])
    ) {
      return;
    }
    vault.modifyEntityField(manifest, "behavior", behavior);
  };

  const confirm = () => {
    setSelectedTemplateId(selectedTemplateIdRef.current);
    dismiss();
  };

  return (
    <Modal
      title={resolveMessage(onboarding?.titleMessage, onboarding.title)}
      open={open}
      onClose={dismiss}
      actions={
        <div className="flex gap-2">
          <ActionButton onPress={dismiss}>
            {resolveMessage(onboarding?.dismissLabelMessage, onboarding.dismissLabel) || t("onboarding.close")}
          </ActionButton>
          {resolvedTemplate ? (
            <ActionButton primary onPress={confirm}>
              {resolveMessage(onboarding?.primaryLabelMessage, onboarding.primaryLabel) || t("onboarding.continue")}
            </ActionButton>
          ) : null}
        </div>
      }
    >
      <div className="flex flex-col gap-4 p-6">
        {resolveMessage(onboarding?.summaryMessage, onboarding.summary) ? (
          <p className="text-sm text-gray-600">{resolveMessage(onboarding?.summaryMessage, onboarding.summary)}</p>
        ) : null}
        {onboarding.renderBody({
          i18n: { resolveMessage },
          ...templateSelection,
          selectedTemplateId: resolvedTemplate?.id || null,
          selectedTemplate: resolvedTemplate,
          setSelectedTemplateId,
          dismiss,
        })}
      </div>
    </Modal>
  );
}
