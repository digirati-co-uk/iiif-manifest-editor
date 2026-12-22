import { cleanImageServiceIds } from "../../helpers/clean-image-service-ids";
import { useTranslations } from "@manifest-editor/i18n";
import { useState, useRef, useEffect } from "react";
import { CalltoButton } from "../../atoms/Button";
import { FlexContainer, FlexContainerColumn } from "../layout/FlexContainer";
import { TabPanel } from "../layout/TabPanel";
import { WarningMessage } from "../../atoms/callouts/WarningMessage";
import { JSONPreview } from "../../atoms/JSONPreview";
import { useCollection, useManifest, useVault } from "react-iiif-vault";
import { PaddingComponentSmall } from "../../atoms/PaddingComponent";

export const ExportToJson: React.FC<{
  close: any;
}> = ({ close }) => {
  const t = useTranslations("ui");
  const [selected, setSelected] = useState(0);

  const [copySuccess, setCopySuccess] = useState(false);
  const textAreaRef = useRef(null);
  const manifest = useManifest();
  const collection = useCollection({} as any);
  const resource = manifest || collection;
  const vault = useVault();

  useEffect(() => {
    setCopySuccess(false);
  }, [selected]);

  function exportSelected() {
    if (!resource) return;
    return selected === 1 ? vault.toPresentation2(resource) : cleanImageServiceIds(vault.toPresentation3(resource));
  }

  function copyToClipboard() {
    if (textAreaRef && textAreaRef.current) {
      navigator.clipboard.writeText(JSON.stringify(exportSelected()));
      setCopySuccess(true);
    }
  }

  const downloadFile = (data: any, fileName: string, fileType: "text/json"): void => {
    // Create a blob with the data we want to download as a file
    const blob = new Blob([data], { type: fileType });
    // Create an anchor element and dispatch a click event on it
    // to trigger a download
    const a = document.createElement("a");
    a.download = fileName;
    a.href = window.URL.createObjectURL(blob);
    const clickEvt = new MouseEvent("click", {
      view: window,
      bubbles: true,
      cancelable: true,
    });
    a.dispatchEvent(clickEvt);
    a.remove();
  };

  const exportToJson = (e: any) => {
    if (!resource) {
      return;
    }
    e.preventDefault();
    downloadFile(
      JSON.stringify(exportSelected()),
      //  defaulting to manifest id for the filename but we can change this.
      resource.id + ".json",
      "text/json"
    );
  };

  return (
    <>
      <FlexContainerColumn justify={"flex-start"} style={{ flex: 1 }}>
        {selected === 1 && <WarningMessage>{t("export.warning")}</WarningMessage>}
        {resource && (
          <TabPanel
            style={{ width: "unset" }}
            menu={[
              {
                label: t("export.presentation3"),
                component: (
                  <JSONPreview>
                    <pre>
                      <code ref={textAreaRef}>
                        {JSON.stringify(cleanImageServiceIds(vault.toPresentation3(resource)), null, 2)}
                      </code>
                    </pre>
                  </JSONPreview>
                ),
              },
              {
                label: t("export.presentation2"),
                component: (
                  <JSONPreview>
                    <pre>
                      <code ref={textAreaRef}>{JSON.stringify(vault.toPresentation2(resource), null, 2)}</code>
                    </pre>
                  </JSONPreview>
                ),
              },
            ]}
            switchPanel={(idx: number) => setSelected(idx)}
            selected={selected}
          />
        )}
      </FlexContainerColumn>

      <FlexContainer style={{ justifyContent: "flex-end" }}>
        <output>{copySuccess ? t("clipboard.copied") : null}</output>
        <PaddingComponentSmall />
        <CalltoButton
          aria-label={t("clipboard.copy")}
          onClick={() => {
            copyToClipboard();
          }}
        >
          {t("clipboard.copy")}
        </CalltoButton>
        <PaddingComponentSmall />
        <CalltoButton
          onClick={(e: any) => {
            exportToJson(e);
          }}
          aria-label={t("export.download")}
        >
          {t("export.download")}
        </CalltoButton>
      </FlexContainer>
    </>
  );
};
