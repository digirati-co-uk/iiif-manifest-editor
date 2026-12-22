import type { Vault } from "@iiif/helpers/vault";
import type { Resource } from "../AppResourceProvider/AppResourceProvider";
import type { EditableResource } from "../EditingStack/EditingStack.types";
import type { ShellLocalisation } from "../i18n/ShellI18n";
import type { CreatorDefinition } from "@manifest-editor/creator-api";
import { useLocalStorage } from "../hooks/use-local-storage";
import { createContext, type ReactNode, type SetStateAction, useCallback, useContext, useEffect, useMemo } from "react";
import invariant from "tiny-invariant";
import type { BackgroundActionDefinition } from "../BackgroundTasks/BackgroundTasks.types";
import { type Config, ConfigProvider } from "../ConfigContext/ConfigContext";
import type {
  AnnotationPanel,
  BackgroundPanel,
  CanvasEditorDefinition,
  EditorDefinition,
  LayoutPanel,
  LayoutProps,
} from "../Layout/Layout.types";
import { useResolvedPluginApp } from "../PluginContext/PluginContext";

export type AppContext = {
  instanceId: string;
  appId: string;
  args?: any;
};

export type LoadedApp = Partial<LayoutProps> & {
  config?: Partial<Config>;
  default: {
    id: string;
    title: string;
    titleMessage?: import("@manifest-editor/i18n/core").MessageReference;
    type?: "manifest" | "launcher";
    project?: boolean;
    projectType?: "Manifest" | "Collection";
    dev?: boolean;
    desktop?: boolean;
    web?: boolean;
    drafts?: boolean;
  };
};

export type MappedApp = {
  metadata: LoadedApp["default"];
  layout: LayoutProps;
  config?: Partial<Config>;
  preset?: PresetDefinition;
};

export type PresetTemplateConfigurationField = {
  id: string;
  label: string;
  labelMessage?: import("@manifest-editor/i18n/core").MessageReference;
  type: "text" | "textarea" | "number" | "boolean" | "select";
  defaultValue?: string | number | boolean;
  options?: Array<{
    label: string;
    labelMessage?: import("@manifest-editor/i18n/core").MessageReference;
    value: string | number | boolean;
  }>;
};

export type PresetTemplateDefinition = {
  id: string;
  label: string;
  labelMessage?: import("@manifest-editor/i18n/core").MessageReference;
  summary: string;
  summaryMessage?: import("@manifest-editor/i18n/core").MessageReference;
  type: "slideshow" | "fullpage" | "scroll";
  previewUrl: string;
  thumbnailUrl: string;
  configuration?: PresetTemplateConfigurationField[];
};

export type PresetPreviewAction = {
  id: string;
  label: string;
  labelMessage?: import("@manifest-editor/i18n/core").MessageReference;
  status?: "available" | "configured" | "active";
  disabled?: boolean;
  onClick: () => void;
};

export type PresetPreviewOptions = {
  mainAction?: PresetPreviewAction;
  actions?: PresetPreviewAction[];
};

export type PresetOnboardingRenderContext = {
  i18n?: Pick<import("@manifest-editor/i18n/core").EditorI18n, "resolveMessage">;
  templates: PresetTemplateDefinition[];
  selectedTemplateId: string | null;
  selectedTemplate: PresetTemplateDefinition | null;
  setSelectedTemplateId: (id: string | null) => void;
  dismiss: () => void;
};

export type PresetPreviewButtonRenderContext = {
  i18n?: Pick<import("@manifest-editor/i18n/core").EditorI18n, "resolveMessage">;
  downloadEnabled?: boolean;
  fileName?: string;
  preview?: PresetPreviewOptions;
  showOnboardingPreviewHint?: boolean;
  onOnboardingPreviewHintClose?: () => void;
};

export type PresetOnboardingDefinition = {
  id: string;
  mode: "global" | "per-resource";
  /** Let the host explicitly open the guide instead of opening it on first visit. */
  autoOpen?: boolean;
  title: string;
  titleMessage?: import("@manifest-editor/i18n/core").MessageReference;
  summary?: string;
  summaryMessage?: import("@manifest-editor/i18n/core").MessageReference;
  openLabel?: string;
  openLabelMessage?: import("@manifest-editor/i18n/core").MessageReference;
  dismissLabel?: string;
  dismissLabelMessage?: import("@manifest-editor/i18n/core").MessageReference;
  primaryLabel?: string;
  primaryLabelMessage?: import("@manifest-editor/i18n/core").MessageReference;
  renderBody: (ctx: PresetOnboardingRenderContext) => ReactNode;
  renderPreviewButton?: (ctx: PresetPreviewButtonRenderContext) => ReactNode;
};

export type PresetDefinition = {
  /** Route explicit editing requests from tools. Ancestors are ordered from outermost to innermost. */
  resolveEditTarget?: (
    resource: Resource,
    root: Resource,
    vault: Vault
  ) =>
    | {
        panel: string;
        /** Defaults to the first docked sidebar. */
        sidebar?: string;
        ancestors?: EditableResource[];
        context?: Omit<EditableResource, "resource">;
      }
    | undefined;
  localisation?: ShellLocalisation;
  onboarding?: PresetOnboardingDefinition;
  templates?: PresetTemplateDefinition[];
  /** Use `replace` with `templates: leedsTemplates` to replace an inherited list. */
  templateStrategy?: "append" | "replace";
  /** Applied to the complete inherited/replaced list, e.g. `(template) => template.id.startsWith("leeds-")`. */
  templateFilter?: (template: PresetTemplateDefinition) => boolean;
  /** Example: `preview: { mainAction: { id: "host-preview", label: "Preview", onClick: openPreview } }`. */
  preview?: PresetPreviewOptions;
};

export interface AppExtension {
  config?: Partial<Config>;
  preset?: PresetDefinition;
  leftPanels?: LayoutPanel[];
  centerPanels?: LayoutPanel[];
  rightPanels?: LayoutPanel[];
  modalPanels?: LayoutPanel[];
  editors?: EditorDefinition[];
  creators?: CreatorDefinition[];
  canvasEditors?: CanvasEditorDefinition[];
  annotations?: AnnotationPanel[];
  background?: BackgroundPanel[];
  backgroundActions?: BackgroundActionDefinition[];
  // Config.
  leftPanelIds?: string[];

  // Side-effects.
  disableSideEffects?: string[];
}

export type AppState = { state: null | any; setState: SetStateAction<any> };

export const PrimeAppReactContext = createContext<MappedApp | null>(null);
export const AppReactContext = createContext<AppContext | null>(null);
export const AppStateReactContext = createContext<{
  state: null | any;
  setState: SetStateAction<any>;
}>({
  state: null,
  setState: () => {
    // no-op
  },
});

export function useAppInstance() {
  const ctx = useContext(AppReactContext);
  invariant(ctx, "Hook useAppInstance must be used inside <AppProvider />");

  return ctx;
}

export function useApp() {
  const app = useContext(PrimeAppReactContext);

  invariant(app, "Hook useApp must be used inside <AppProvider />");

  return app;
}

export function useAppState<S = any>() {
  return useContext(AppStateReactContext);
}

export function getSelectedPresetTemplate(templates: PresetTemplateDefinition[], selectedTemplateId?: string | null) {
  return templates.find((template) => template.id === selectedTemplateId) || null;
}

export function usePresetTemplateSelection() {
  const app = useApp();
  const { state, setState } = useAppState<{ presetTemplateId?: string | null }>();
  const templates = app.preset?.templates || [];
  const selectedTemplateId = typeof state?.presetTemplateId === "string" ? state.presetTemplateId : null;
  const selectedTemplate = useMemo(
    () => getSelectedPresetTemplate(templates, selectedTemplateId),
    [selectedTemplateId, templates]
  );
  const setSelectedTemplateId = useCallback(
    (presetTemplateId: string | null) => setState({ presetTemplateId }),
    [setState]
  );

  return { templates, selectedTemplateId, selectedTemplate, setSelectedTemplateId };
}

function AppStateProvider(props: {
  instanceId: string;
  appId: string;
  initialState?: any;
  args?: any;
  children: ReactNode;
}) {
  const [state, _setState, stateRef] = useLocalStorage(
    `app-state/${props.appId}/${props.instanceId}`,
    props.initialState || {}
  );

  const setState = useCallback((partial: any) => {
    const existing = stateRef.current ? JSON.parse(stateRef.current || "{}") : {};
    const partialState = (typeof partial === "function" ? partial(existing) : partial) || {};

    _setState({
      ...existing,
      ...partialState,
    });
  }, []);

  useEffect(() => {
    if (props.args) {
      setState(props.args);
    }
  }, [props.appId]);

  const ctx = useMemo(() => ({ state: state || {}, setState }), [setState, state]);

  return <AppStateReactContext.Provider value={ctx}>{props.children}</AppStateReactContext.Provider>;
}

export function AppProvider({
  instanceId,
  appId,
  args,
  definition,
  children,
  initialState,
}: {
  initialState?: any;
  instanceId: string;
  appId: string;
  args?: any;
  definition: MappedApp;
  children: ReactNode;
}) {
  const ctx = useMemo(() => ({ instanceId, appId, args }), [instanceId, appId, args]);
  const _initialState = useMemo(() => initialState || {}, [instanceId]);
  const resolvedDefinition = useResolvedPluginApp(definition, appId);

  // Current App is now put in the "Prime" context.
  return (
    <ConfigProvider config={resolvedDefinition.config || {}}>
      <PrimeAppReactContext.Provider value={resolvedDefinition}>
        <AppReactContext.Provider value={ctx}>
          <AppStateProvider instanceId={ctx.instanceId} appId={ctx.appId} args={ctx.args} initialState={_initialState}>
            {children}
          </AppStateProvider>
        </AppReactContext.Provider>
      </PrimeAppReactContext.Provider>
    </ConfigProvider>
  );
}
