import { useAnnotationInfo } from "@manifest-editor/editors";
import { ResourceEditingProvider } from "@manifest-editor/shell";
import { useMemo } from "react";
import { AnnotationContext } from "react-iiif-vault";
import { TourNormalAnnotationEditor } from "./TourNormalAnnotationEditor";
import { TourPaintingAnnotationEditor } from "./TourPaintingAnnotationEditor";

export function TourAnnotationEditor({
  editAlignment = false,
  index = 0,
  tourStyle = "linear",
  useSlideshowWorkbench = false,
}: {
  editAlignment?: boolean;
  index?: number;
  tourStyle?: "linear" | "non-linear";
  useSlideshowWorkbench?: boolean;
}) {
  const [annotation, { annotationTarget, highlightProps }] = useAnnotationInfo();
  const cardProps = { ...highlightProps, "data-exhibition-tour-step-id": annotation?.id };

  const resource = useMemo(() => {
    if (annotationTarget) {
      return { id: annotationTarget, type: "Annotation" };
    }
    return { id: annotation?.id as string, type: "Annotation" };
  }, [annotation?.id, annotationTarget]);

  if (annotationTarget) {
    return (
      <ResourceEditingProvider resource={resource}>
        <AnnotationContext annotation={annotationTarget}>
          <TourPaintingAnnotationEditor
            editAlignment={editAlignment}
            originalAnnotationId={annotation?.id}
            highlightProps={cardProps}
            index={index}
            tourStyle={tourStyle}
            useSlideshowWorkbench={useSlideshowWorkbench}
          />
        </AnnotationContext>
      </ResourceEditingProvider>
    );
  }

  return (
    <ResourceEditingProvider resource={resource}>
      <TourNormalAnnotationEditor
        editAlignment={editAlignment}
        highlightProps={cardProps}
        index={index}
        tourStyle={tourStyle}
        useSlideshowWorkbench={useSlideshowWorkbench}
      />
    </ResourceEditingProvider>
  );
}
