import { leedsDigitalCollection } from "iiif-browser/digital-collections";

// Item pages are HTML. Running the media and JSON probes first can exhaust the
// whole timeout before the browser gets a chance to discover the manifest.
export function isLeedsCollectionItem(url: string) {
  return (
    url.startsWith(leedsDigitalCollection.urlPrefix) &&
    /^\d+(?:[/?#]|$)/.test(url.slice(leedsDigitalCollection.urlPrefix.length))
  );
}

export function resolveCollectionItem(url: string, signal: AbortSignal) {
  if (!isLeedsCollectionItem(url)) return undefined;
  return leedsDigitalCollection.toIIIF(url, { requestInitOptions: { signal } }).then((result) => result?.id ?? null);
}
