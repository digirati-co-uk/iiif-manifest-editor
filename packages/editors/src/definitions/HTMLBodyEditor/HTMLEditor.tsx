import { useTranslations } from "@manifest-editor/i18n";
import type { Reference } from "@iiif/presentation-3";
import { PaddedSidebarContainer } from "@manifest-editor/components";
import { useConfig, useEditor, useGenericEditor } from "@manifest-editor/shell";
import { InputContainer, InputLabel } from "../../components/Input";
import { RichTextLanguageField } from "../../components/RichTextLanguageField/RichTextLanguageField";
import { TextGranularityEditor } from "../../components/TextGranularityEditor/TextGranularityEditor";

export function HTMLEditor() {
  const { annotation } = useEditor();

  const body = annotation.body.get();

  return (
    <PaddedSidebarContainer>
      {body.map((item) => (
        <HTMLEditorItem key={item.id} item={item as any} />
      ))}
    </PaddedSidebarContainer>
  );
}

function HTMLEditorItem({ item }: { item: Reference }) {
  const t = useTranslations("editors");
  const { i18n } = useConfig();
  const editor = useGenericEditor(item);

  const { textGranularity } = editor.extensions;
  const { language, value } = editor.descriptive;
  const { motivation, mediaType } = editor.technical;

  const mt = mediaType.get();

  if (mt === "Image") {
    return <img src={item.id} alt="" />;
  }

  return (
    <>
      <InputContainer $wide id={value.containerId()}>
        <InputLabel>{t("ui.htmlBody")}</InputLabel>

        <RichTextLanguageField
          value={value.get()}
          language={language.get() as any}
          onUpdateLanguage={(lng) => language.set(lng as any)}
          languages={i18n.availableLanguages}
          onUpdate={(e) => value.set(e)}
        />
      </InputContainer>

      {i18n.textGranularityEnabled && motivation.get() !== "painting" ? (
        <TextGranularityEditor
          focusId={textGranularity.focusId()}
          value={textGranularity.get()}
          onChange={(e) => textGranularity.set(e)}
        />
      ) : null}
    </>
  );
}
