import { useTranslations } from "@manifest-editor/i18n";
import { BoxSelector } from "@iiif/helpers";
import { FieldsetContainer, Input, InputContainer, InputLabel } from "../../components/Input";
import { FlexContainer, FlexContainerColumn } from "@manifest-editor/ui/components/layout/FlexContainer";
import type { ReactNode } from "react";

interface BoxSelectorFieldProps {
  selector: BoxSelector;
  form?: boolean;
  inlineFieldset?: boolean;
  onSubmit?: (selector: BoxSelector) => void;
  children?: ReactNode;
  isDisabled?: boolean;
}

export function BoxSelectorField({
  selector,
  form,
  onSubmit,
  inlineFieldset,
  isDisabled,
  children,
}: BoxSelectorFieldProps) {
  const t = useTranslations("editors");
  if (!selector.spatial || selector.spatial.unit !== "pixel") {
    return null;
  }

  // Parsing the same annotation creates a fresh selector on every render.
  // Reset uncontrolled inputs only when the stored coordinates change.
  const { x, y, width, height } = selector.spatial;
  const fields = (
    <FieldsetContainer id="box-selector-fieldset" $inline={inlineFieldset}>
      <FlexContainer key={`${x},${y},${width},${height}`}>
        <input type="hidden" name="selector.type" value="BoxSelector" />
        <FlexContainerColumn style={{ width: "100%", marginRight: "0.4em" }}>
          <InputContainer>
            <InputLabel $margin htmlFor="selector-x">
              x
            </InputLabel>
            <Input id="selector-x" name="selector.x" type="number" defaultValue={x} disabled={isDisabled} />
          </InputContainer>
        </FlexContainerColumn>
        <FlexContainerColumn style={{ width: "100%", marginRight: "0.4em" }}>
          <InputContainer>
            <InputLabel $margin htmlFor="selector-y">
              y
            </InputLabel>
            <Input id="selector-y" name="selector.y" type="number" defaultValue={y} disabled={isDisabled} />
          </InputContainer>
        </FlexContainerColumn>
        <FlexContainerColumn style={{ width: "100%", marginRight: "0.4em" }}>
          <InputContainer>
            <InputLabel $margin htmlFor="selector-width">
              {t("ui.width")}
            </InputLabel>
            <Input id="selector-width" name="selector.width" type="number" defaultValue={width} disabled={isDisabled} />
          </InputContainer>
        </FlexContainerColumn>
        <FlexContainerColumn style={{ width: "100%", marginRight: "0.4em" }}>
          <InputContainer>
            <InputLabel $margin htmlFor="selector-height">
              {t("ui.height")}
            </InputLabel>
            <Input
              id="selector-height"
              name="selector.height"
              type="number"
              defaultValue={height}
              disabled={isDisabled}
            />
          </InputContainer>
        </FlexContainerColumn>
      </FlexContainer>
      {children}
    </FieldsetContainer>
  );

  if (form) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (onSubmit) {
            const data = new FormData(e.target as HTMLFormElement);
            const object = Object.fromEntries(data.entries());

            onSubmit({
              type: "BoxSelector",
              spatial: {
                x: Number(object["selector.x"]),
                y: Number(object["selector.y"]),
                width: Number(object["selector.width"]),
                height: Number(object["selector.height"]),
              },
            });
          }
        }}
      >
        {fields}
      </form>
    );
  }

  return fields;
}
