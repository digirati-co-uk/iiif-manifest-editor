import { isAudioCanvas } from "../audio-slide";
import { AudioSlideThumbnail } from "./AudioSlideThumbnail";
import { LazyThumbnail, useCanvasRenderingStrategy } from "@manifest-editor/components";
import { getInternationalStringText, useInStack } from "@manifest-editor/editors";
import { forwardRef } from "react";
import { LocaleString, useCanvas, useVault } from "react-iiif-vault";
import { twMerge } from "tailwind-merge";
import { getClassName, getGridStats } from "../helpers";
import { SlideshowSlidePreview } from "./SlideshowSlidePreview";

export interface ExhibitionItemProps extends React.HTMLAttributes<HTMLDivElement> {
  isFirst: boolean;
  onClick: () => void;
  item: { id: string };
}

export const ExhibitionItem = forwardRef<HTMLDivElement, ExhibitionItemProps>(function ExhibitionItem(
  { isFirst, item, children: divChildren, onClick, ...props },
  ref
) {
  const canvas = useCanvas();
  const vault = useVault();
  const strategy = useCanvasRenderingStrategy();
  const behavior = canvas?.behavior || [];
  const cover = behavior.includes("cover") || behavior.includes("image-cover");
  // A wide grid cell can be much shorter than the canvas. Fit the entire
  // composition before the thumbnail positions its paintings by percentage.
  const fitComposition = behavior.includes("multi-image") && !cover && canvas?.width && canvas.height;
  const currentCanvas = useInStack("Canvas");
  const className = getClassName(canvas?.behavior, isFirst);
  const { isBottom, isImage, isInfo, isLeft } = getGridStats(canvas?.behavior);

  const isSelected = currentCanvas?.resource.source?.id === canvas?.id;
  const label = getInternationalStringText(canvas?.label, "Untitled");
  const isSlideshowItem = behavior.includes("w-12") && behavior.includes("h-8");

  let children = null;
  if (isAudioCanvas(vault, canvas)) {
    children = <AudioSlideThumbnail />;
  } else if (isSlideshowItem) {
    children = <SlideshowSlidePreview className="pointer-events-none h-full w-full" mode="preview" />;
  } else if (isInfo) {
    children = (
      <div className="bg-black w-full h-full text-white max-h-40">
        <div className="p-1.5 text-[4px]">
          {strategy.type === "textual-content" ? (
            <LocaleString enableDangerouslySetInnerHTML>{strategy.items[0]?.text}</LocaleString>
          ) : null}
        </div>
      </div>
    );
  } else {
    children = (
      <div
        className={twMerge(
          "flex h-full max-h-full min-h-0",
          isLeft ? "flex-row-reverse" : isBottom ? "flex-col" : "flex-row"
        )}
      >
        <div
          className="flex-1 overflow-hidden relative justify-self-stretch"
          style={{
            backgroundColor: (canvas as any)?.backgroundColor,
            containerType: fitComposition ? "size" : undefined,
          }}
        >
          <div
            className="absolute inset-0 w-full h-full"
            style={
              fitComposition
                ? {
                    margin: "auto",
                    width: `min(100%, ${(100 * canvas.width) / canvas.height}cqh)`,
                    height: `min(100%, ${(100 * canvas.height) / canvas.width}cqw)`,
                  }
                : undefined
            }
          >
            <LazyThumbnail cover={cover} fade={false} />
          </div>
        </div>
        {isImage ? null : (
          <div
            className={`${isBottom ? "min-h-3 w-full" : "w-1/3"} flex-shrink-0 self-stretch p-2 text-white bg-black rounded`}
          >
            <div className="p-1.5 text-[4px]">
              <LocaleString className="block mb-1 text-[5px]">{canvas?.label}</LocaleString>
              <LocaleString>{canvas?.summary}</LocaleString>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={twMerge(
        className,
        "bg-me-gray-700 overflow-hidden hover:ring-2 ring-me-primary-500 relative",
        isSelected ? "ring-2 ring-me-primary-500" : ""
      )}
      {...props}
    >
      {children}
      <button
        type="button"
        className="absolute inset-0 z-20 cursor-pointer bg-transparent focus:outline focus:outline-2 focus:outline-offset-[-2px] focus:outline-me-primary-500"
        aria-label={`Edit slide ${label}`}
        onClick={onClick}
      />
      {divChildren}
    </div>
  );
});
