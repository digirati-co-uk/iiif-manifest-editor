import { useEditorI18n, useTranslations } from "@manifest-editor/i18n";
import {
  Dropdown,
  DropdownDivider,
  DropdownItem,
  DropdownLabel,
  DropdownMenu,
} from "@manifest-editor/ui/atoms/Dropdown";
import { BackIcon } from "@manifest-editor/ui/icons/BackIcon";
import { CloseIcon } from "@manifest-editor/ui/icons/CloseIcon";
import { StarIcon } from "@manifest-editor/ui/icons/StarIcon";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import useDropdownMenu from "../../use-dropdown-menu";
import { ErrorBoundary } from "react-error-boundary";
import { ReactVaultContext } from "react-iiif-vault";
import type { TransitionStatus } from "react-transition-group";
import styled, { css } from "styled-components";
import { useAppState } from "../../AppContext/AppContext";
import { useLayoutProvider } from "../Layout.context";
import { renderHelper } from "../Layout.helpers";
import type { LayoutPanel, PanelActions, PanelState, PinnablePanelActions, PinnablePanelState } from "../Layout.types";
import { PanelError } from "./PanelError";

const OverrideScrollbar = "OverrideScrollbar";

interface ModularPanelProps {
  panel?: LayoutPanel;
  isLeft?: boolean;
  state: PinnablePanelState | PanelState;
  actions: PanelActions;
  pinActions?: PinnablePanelActions;
  transition?: TransitionStatus;
  noHeader?: boolean;
  isModal?: boolean;
  close?: () => void;
  available?: LayoutPanel[];
  style?: any;
}

const LayoutTitleReactContext = createContext<(title: string) => void>(null as any);

export function useSetCustomTitle() {
  return useContext(LayoutTitleReactContext);
}

const ModularPanelWrapper = styled.div<{ $floating?: boolean; $state?: TransitionStatus; $flipped?: boolean }>`
  display: flex;
  flex-direction: column;
  position: relative;
  height: 100%;
  overflow: hidden;
  transition: transform 300ms;

  &[data-header="false"] {
    border-top: 1px solid #e4e7f0;
  }

  &[data-modal="true"] {
    width: 100%;
  }

  &[data-floating="true"] {
    margin: 10px;
    border-radius: 5px;
    overflow: hidden;
    background: #fff;
  }

  &[data-state="entering"],
  &[data-state="entered"] {
    transform: translateX(0);
  }

  &[data-state="exiting"],
  &[data-state="exited"] {
    transform: translateX(100%);
  }

  &[data-state="exiting"][data-flipped="true"],
  &[data-state="exited"][data-flipped="true"] {
    transform: translateX(0);
  }

  &[data-state="exiting"][data-flipped="false"],
  &[data-state="exited"][data-flipped="false"] {
    transform: translateX(100%);
  }

  &[data-state="entering"][data-flipped="true"],
  &[data-state="entered"][data-flipped="true"] {
    transform: translateX(0);
  }

  &[data-state="entering"][data-flipped="false"],
  &[data-state="entered"][data-flipped="false"] {
    transform: translateX(100%);
  }

  &[data-state="unmounted"] {
    transform: translateX(100%);
  }
`;

export const ModularPanelHeader = styled.div<{ $tabs?: boolean; $error?: boolean }>`
  background: #fff;
  display: flex;
  height: 2.8em;
  align-items: center;
  z-index: 2;

  &[data-tabs="true"] {
    box-shadow: inset 0 1px 0 0 rgba(0, 0, 0, 0.17);
  }

  &[data-tabs="false"] {
    box-shadow:
      inset 0 -1px 0 0 rgba(0, 0, 0, 0.17),
      inset 0 1px 0 0 rgba(0, 0, 0, 0.17);
  }

  &[data-error="true"] {
    color: #b61717;
    background: #ffc2d2;
    box-shadow: inset 0 -5px 10px 0 rgba(255, 255, 255, 0.5);
  }
`;

export const ModulePanelButton = styled.button`
  border: none;
  background: transparent;
  padding: 0 0.4em;
  margin: 0.3em;
  min-width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 3px;
  &:focus-visible {
    outline: 2px solid #b84c74;
    outline-offset: 2px;
  }
  &:hover {
    background: #eee;
  }
  svg {
    font-size: 1.2em;
  }
`;

const ModulePanelSpacer = styled.div`
  flex: 1 1 0px;
`;

const ModularPanelLabel = styled.h2`
  font-size: 0.875em;
  font-weight: 400;
  margin: 0;
  flex: 1 1 0px;
  padding-left: 1em;
  text-align: center;
  align-self: center;
`;

const ModularPanelContent = styled.div`
  flex: 1 1 0px;
  display: flex;

  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;

  > * {
    min-width: 0;
  }
`;

export function ModularPanel({
  panel,
  state,
  actions,
  isLeft,
  pinActions = actions as any,
  transition,
  close,
  available = [],
  style,
  noHeader,
  isModal,
}: ModularPanelProps) {
  const { resolveMessage } = useEditorI18n();

  const t = useTranslations("shell");

  const vault = useContext(ReactVaultContext) || null;
  const [didError, setDidError] = useState(false);
  const appState = useAppState();
  const layout = useLayoutProvider();
  const { tabs, pinnable, hideHeader } = panel?.options || {};
  const switchablePanels = useMemo(() => {
    return (available || []).filter((p) => !p.requiresState);
  }, [available]);
  const { itemProps, isOpen, setIsOpen } = useDropdownMenu(switchablePanels.length);
  const [customTitle, setCustomTitle] = useState("");
  const setCustomTitleRef = useRef<((title: string) => void) | undefined>(undefined);

  useEffect(() => setDidError(false), [appState.state.canvasId, panel?.id]);

  useEffect(() => setCustomTitle(""), [panel]);

  useEffect(() => {
    setCustomTitleRef.current = setCustomTitle;
    return () => {
      setCustomTitleRef.current = undefined;
    };
  }, []);

  const _setCustomTitle = useCallback((title: string) => {
    if (setCustomTitleRef.current) {
      setCustomTitleRef.current(title);
    }
  }, []);

  const backAction = useCallback(
    (e?: React.MouseEvent) => {
      const originalCallback = panel
        ? state.stack.length
          ? actions.popStack
          : panel.backAction
            ? () => panel && panel.backAction && panel.backAction(state, { ...layout, current: actions }, appState)
            : null
        : null;

      if (e && (!originalCallback || e.metaKey) && switchablePanels.length) {
        e.preventDefault();
        setIsOpen(true);
      } else {
        originalCallback?.();
      }
    },
    [actions, appState, layout, panel, setIsOpen, state, switchablePanels.length]
  );

  const menuHandler = (newPanel: LayoutPanel) => {
    actions.change({
      id: newPanel.id,
      state: newPanel.defaultState,
      stacked: !!(state.stack.length || panel?.backAction),
    });
  };

  if (!panel || !state.current) {
    return null;
  }

  const backButton =
    panel.backAction || state.stack.length ? (
      <ModulePanelButton aria-label={t("actions.back")} onClick={backAction}>
        <BackIcon aria-hidden="true" />
      </ModulePanelButton>
    ) : null;

  const closeButton = (
    <ModulePanelButton aria-label={t("actions.closePanel")} onClick={close || actions.close}>
      <CloseIcon aria-hidden="true" />
    </ModulePanelButton>
  );

  return (
    <LayoutTitleReactContext.Provider value={_setCustomTitle}>
      <ModularPanelWrapper
        data-panel-id={panel.id}
        data-modal={isModal}
        data-state={transition}
        data-flipped={isLeft}
        style={style}
        data-header={!noHeader}
      >
        {noHeader ? null : (
          <ModularPanelHeader data-tabs={!!tabs} data-error={didError}>
            <Dropdown style={{ display: "flex", height: "100%" }}>
              {panel.renderBackAction ? panel.renderBackAction({ backAction, fallback: backButton }) : backButton}
              {switchablePanels.length ? (
                <DropdownMenu $open={isOpen} role="menu" style={{ left: "0.5em" }}>
                  <DropdownLabel>{t("panels.all")}</DropdownLabel>
                  <DropdownDivider />
                  {switchablePanels.map((newPanel, i) => (
                    <DropdownItem
                      key={i}
                      {...(itemProps as any)[i]}
                      onClick={() => menuHandler(newPanel)}
                      $active={panel.id === newPanel.id}
                    >
                      {resolveMessage(newPanel?.labelMessage, newPanel.label)}
                    </DropdownItem>
                  ))}
                </DropdownMenu>
              ) : null}
            </Dropdown>

            {customTitle ? (
              <ModularPanelLabel as={isLeft ? "h1" : "h2"}>{customTitle}</ModularPanelLabel>
            ) : hideHeader ? (
              <ModulePanelSpacer />
            ) : (
              <ModularPanelLabel as={isLeft ? "h1" : "h2"}>
                {resolveMessage(panel?.labelMessage, panel.label)}
              </ModularPanelLabel>
            )}
            {pinnable ? (
              (state as PinnablePanelState).pinned ? (
                <ModulePanelButton aria-label={t("panels.unpin")} onClick={pinActions.unpin}>
                  <StarIcon aria-hidden="true" fill="orange" />
                </ModulePanelButton>
              ) : (
                <ModulePanelButton
                  aria-label={t("panels.pin")}
                  onClick={() => pinActions.pin({ id: panel.id, state: state.state })}
                >
                  <StarIcon aria-hidden="true" fill="#ddd" />
                </ModulePanelButton>
              )
            ) : null}
            {panel.renderCloseAction
              ? panel.renderCloseAction({ closeAction: close || actions.close, fallback: closeButton })
              : closeButton}
          </ModularPanelHeader>
        )}
        <ModularPanelContent className={OverrideScrollbar}>
          <ErrorBoundary
            // onResetKeysChange={() => setDidError(false)}
            onError={() => setDidError(true)}
            FallbackComponent={PanelError}
            resetKeys={[appState.state.canvasId, panel?.id]}
            onReset={() => setDidError(false)}
          >
            {renderHelper(
              panel.render(
                state.state || panel.defaultState || {},
                { ...layout, current: actions, vault: vault as any, transition, isModal },
                appState
              )
            )}
          </ErrorBoundary>
        </ModularPanelContent>
      </ModularPanelWrapper>
    </LayoutTitleReactContext.Provider>
  );
}
