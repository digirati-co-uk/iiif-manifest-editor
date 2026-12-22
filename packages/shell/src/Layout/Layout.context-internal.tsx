import { isSpecificResource } from "@iiif/parser";
import type { Reference, SpecificResource } from "@iiif/presentation-3";
import type { CreatableResource } from "@manifest-editor/creator-api";
import { type ReactNode, memo, useEffect, useMemo, useReducer, useRef } from "react";
import { useVault } from "react-iiif-vault";
import { useAppResource } from "../AppResourceProvider/AppResourceProvider";
import invariant from "tiny-invariant";
import { useApp } from "../AppContext/AppContext";
import { useEditingStack } from "../EditingStack/EditingStack";
import type { EditableResource } from "../EditingStack/EditingStack.types";
import { LayoutActionsReactContext, LayoutStateReactContext } from "./Layout.context";
import { usePanelActions } from "./Layout.hooks";
import { getDefaultLayoutState, layoutReducer } from "./Layout.reducer";
import { revealEditorField } from "./reveal-editor-field";
import type { EditOptions, PinnablePanelActions } from "./Layout.types";
import { useEmitter } from "../hooks/use-event";

function parse(args: string | { id: string; state?: any; stacked?: boolean }, _state?: any): any {
  if (typeof args === "string") {
    return { id: args, state: _state };
  }
  return args;
}

export const LayoutProvider = memo(function LayoutProvider(props: { children: ReactNode }) {
  const app = useApp();
  const emitter = useEmitter();
  const available = app.layout;
  const root = useAppResource();
  const vault = useVault();
  const resolveEditTarget = app.preset?.resolveEditTarget;
  const cancelReveal = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancelReveal.current?.(), []);

  const [state, dispatch] = useReducer(layoutReducer, undefined, getDefaultLayoutState);
  // Sidebar effects can select a default resource or close the editor. Apply an explicit
  // destination after the sidebar has mounted and those effects have dispatched.
  const pendingEdit = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    const complete = pendingEdit.current;
    pendingEdit.current = undefined;
    complete?.();
  }, [state.leftPanel]);

  const actions = {
    centerPanel: usePanelActions("centerPanel", dispatch),
    leftPanel: usePanelActions("leftPanel", dispatch),
    rightPanel: usePanelActions("rightPanel", dispatch),
    pinnedRightPanel: usePanelActions("pinnedRightPanel", dispatch) as PinnablePanelActions,
    modal: usePanelActions("modal", dispatch),
    editingStack: useEditingStack(),
  };

  function find(id: any) {
    const right = available.rightPanels.find((r) => r.id === id);
    if (right) {
      return [right, actions.rightPanel, actions.pinnedRightPanel] as const;
    }

    const center = available.centerPanels.find((r) => r.id === id);
    if (center) {
      return [center, actions.centerPanel] as const;
    }

    const left = available.leftPanels.find((r) => r.id === id);
    if (left) {
      if (left.modal) {
        return [left, actions.modal] as const;
      }
      return [left, actions.leftPanel] as const;
    }

    invariant(false, `Was not able to find panel with id "${id}"`);
  }

  function open(args: string | { id: string; state?: any; stacked?: boolean }, _state?: any): void {
    const { id, state, stacked } = parse(args, _state);
    const [found, actions, pinnable] = find(id);

    if (pinnable && found.options?.openPinned) {
      pinnable.pin({
        id,
        state: { ...(found.defaultState || {}), ...(state || {}) },
      });
    } else {
      const openData = {
        id,
        state: { ...(found.defaultState || {}), ...(state || {}) },
        stacked,
      };

      emitter.emit("layout.open", openData);
      actions.open(openData);
    }
  }

  function stack(args: string | { id: string; state?: any }, _state?: any): void {
    const { id, state } = parse(args, _state);
    const [found, actions] = find(id);

    const openData = {
      id,
      state: { ...(found.defaultState || {}), ...(state || {}) },
      stacked: true,
    };

    emitter.emit("layout.open", openData);
    actions.open(openData);
  }

  function change(args: string | { id: string; state?: any; stacked?: boolean }, _state?: any): void {
    const { id, state, stacked } = parse(args, _state);
    const [found, actions] = find(id);
    const changeData = {
      id,
      state: { ...(found.defaultState || {}), ...(state || {}) },
      stacked,
    };

    emitter.emit("layout.change", changeData);
    actions.change(changeData);
  }

  function close(args: string | { id: string; state?: any }, _state?: any): void {
    const { id } = parse(args, _state);
    const [, actions] = find(id);

    emitter.emit("layout.close", { id });
    actions.close();
  }

  function toggle(args: string | { id: string; state?: any }, _state?: any): void {
    const { id } = parse(args, _state);
    const [, actions] = find(id);

    emitter.emit("layout.toggle", { id });
    actions.toggle();
  }

  function edit(
    resource: Reference | SpecificResource,
    context: Omit<EditableResource, "resource"> = {},
    { reset, property, stacked, forceOpen, openInEditor, selectedTab, field }: EditOptions = {}
  ) {
    // The preset may redirect an edit as a field mounts. Keep its pending reveal across that redirect.
    if (field || openInEditor) {
      cancelReveal.current?.();
      cancelReveal.current = undefined;
    }
    const toEdit: EditableResource = {
      resource: isSpecificResource(resource)
        ? resource
        : {
            type: "SpecificResource",
            source: resource,
          },
      ...context,
    };

    const target = openInEditor ? resolveEditTarget?.(toEdit.resource.source, root, vault) : undefined;
    function completeEdit() {
      if (openInEditor) {
        if (target && available.centerPanels.some((panel) => panel.id === target.panel)) {
          open(target.panel);
          actions.editingStack.close();
          for (const ancestor of target.ancestors || []) actions.editingStack.edit(ancestor);
          Object.assign(toEdit, target.context, context);
        } else {
          actions.centerPanel.popStack();
        }
      }

      emitter.emit("layout.edit", toEdit);
      actions.editingStack.edit(toEdit, reset);

      if (available.rightPanels.find((e) => e.id === "@manifest-editor/editor")) {
        const show = forceOpen || openInEditor ? actions.rightPanel.open : actions.rightPanel.change;
        show({
          id: "@manifest-editor/editor",
          stacked: stacked !== false,
          state: { property: property ?? field?.path.split("/")[1], currentTab: selectedTab },
          unique: true,
        });
        if (field) cancelReveal.current = revealEditorField(field.resource ?? toEdit.resource.source, field);
      }
    }

    if (openInEditor) {
      const docked = available.leftPanels.filter((panel) => !panel.modal && !panel.requiresState);
      const sidebar = docked.find((panel) => panel.id === target?.sidebar) ?? docked[0];
      if (sidebar) {
        pendingEdit.current = completeEdit;
        actions.leftPanel.open({ id: sidebar.id, state: { ...sidebar.defaultState } });
        return;
      }
    }
    completeEdit();
  }

  async function create(resource: CreatableResource) {
    actions.editingStack.create(resource, {});
    emitter.emit("layout.create", resource);
    if (available.modals?.find((e) => e.id === "@manifest-editor/creator")) {
      actions.modal.open({
        id: "@manifest-editor/creator",
        stacked: true,
        unique: true,
        state: resource,
      });
    } else if (available.rightPanels.find((e) => e.id === "@manifest-editor/creator")) {
      actions.rightPanel.open({
        id: "@manifest-editor/creator",
        stacked: true,
        unique: true,
        state: resource,
      });
    }
  }

  const otherActions = {
    open,
    change,
    close,
    toggle,
    stack,
    edit,
    create,
  };

  return (
    <LayoutActionsReactContext.Provider
      // oxlint-disable-next-line react/exhaustive-deps -- Actions do not change.
      value={useMemo(() => ({ ...actions, ...otherActions }), [available, resolveEditTarget, root, vault])}
    >
      <LayoutStateReactContext.Provider value={state}>{props.children}</LayoutStateReactContext.Provider>
    </LayoutActionsReactContext.Provider>
  );
});
