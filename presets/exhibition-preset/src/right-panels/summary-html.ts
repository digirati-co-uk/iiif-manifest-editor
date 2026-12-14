import type { InternationalString } from "@iiif/presentation-3";

const allowedTags = new Set([
  "a",
  "blockquote",
  "br",
  "code",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "li",
  "ol",
  "p",
  "pre",
  "s",
  "span",
  "strong",
  "u",
  "ul",
]);

const allowedAttributes: Record<string, Set<string>> = {
  a: new Set(["href", "rel", "target", "title"]),
  img: new Set(["alt", "data-iiif-image", "loading", "src", "title"]),
};

export function normalizeSummaryForHtmlEditor(value: unknown): InternationalString {
  const languageMap = toLanguageMap(value);
  const normalized: InternationalString = {};

  for (const [language, values] of Object.entries(languageMap)) {
    const html = values
      .filter((item): item is string => typeof item === "string")
      .map((item) => (isHtmlValue(item) ? sanitizeSummaryHtml(item) : textToParagraphHtml(item)))
      .filter(Boolean)
      .join("");

    if (html) {
      normalized[language] = [html];
    }
  }

  return normalized;
}

export function normalizeSummaryForSave(value: InternationalString): InternationalString {
  const normalized: InternationalString = {};

  for (const [language, values] of Object.entries(value || {})) {
    const html = (values || [])
      .filter((item): item is string => typeof item === "string")
      .map((item) => (isHtmlValue(item) ? sanitizeSummaryHtml(item) : textToParagraphHtml(item)))
      .filter(Boolean)
      .join("");

    if (html) {
      normalized[language] = [html];
    }
  }

  return Object.keys(normalized).length ? normalized : { none: [""] };
}

/**
 * What the summary field should be given. Saving tidies the text (wrapping it in a paragraph and trimming it), and
 * handing that straight back rebuilds the input mid-word. While the stored value is still the tidied form of what
 * was last typed, the field keeps exactly what was typed.
 */
export function summaryFieldValue(stored: unknown, typed: InternationalString | null): InternationalString {
  if (typed && JSON.stringify(normalizeSummaryForSave(typed)) === JSON.stringify(stored)) return typed;
  return normalizeSummaryForHtmlEditor(stored);
}

export function getLanguageMapHtml(value: unknown): string {
  return Object.values(normalizeSummaryForHtmlEditor(value))
    .flatMap((item) => (Array.isArray(item) ? item : [item]))
    .filter((item): item is string => typeof item === "string")
    .join("");
}

export function sanitizeSummaryHtml(value: string): string {
  if (typeof document === "undefined") {
    return sanitizeSummaryHtmlFallback(value);
  }

  const template = document.createElement("template");
  template.innerHTML = value || "";

  sanitizeNode(template.content);

  return template.innerHTML;
}

function sanitizeNode(node: Node) {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const element = child as HTMLElement;
      const tagName = element.tagName.toLowerCase();

      if (!allowedTags.has(tagName)) {
        sanitizeNode(element);
        element.replaceWith(...Array.from(element.childNodes));
        continue;
      }

      for (const attribute of Array.from(element.attributes)) {
        const name = attribute.name.toLowerCase();
        if (!isAllowedAttribute(tagName, name, attribute.value)) {
          element.removeAttribute(attribute.name);
        }
      }

      if (
        tagName === "a" &&
        element.getAttribute("target")?.toLowerCase() === "_blank"
      ) {
        element.setAttribute("rel", "noopener noreferrer");
      }
    }

    sanitizeNode(child);
  }
}

export function toLanguageMap(value: unknown): Record<string, string[]> {
  if (!value) return {};
  if (typeof value === "string") return { none: [value] };
  if (Array.isArray(value)) return { none: value.filter((item): item is string => typeof item === "string") };

  if (typeof value === "object") {
    const entries: Record<string, string[]> = {};

    for (const [language, item] of Object.entries(value)) {
      const values = Array.isArray(item) ? item : [item];
      entries[language] = values.filter((entry): entry is string => typeof entry === "string");
    }

    return entries;
  }

  return {};
}

function isHtmlValue(value: string) {
  return value.trimStart().startsWith("<");
}

function textToParagraphHtml(value: string) {
  return value
    .replace(/\r\n?/g, "\n")
    .split(/\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
    .join("");
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeSummaryHtmlFallback(value: string) {
  return (value || "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(
      /<\s*(\/?)\s*([a-z0-9]+)([^>]*)>/gi,
      (_tag, closing: string, rawTagName: string, rawAttributes: string) => {
        const tagName = rawTagName.toLowerCase();
        if (!allowedTags.has(tagName)) return "";
        if (closing) return `</${tagName}>`;

        const attributes = new Map<string, string>();
        const attributePattern =
          /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

        for (const match of rawAttributes.matchAll(attributePattern)) {
          const name = match[1]!.toLowerCase();
          const attributeValue = match[2] ?? match[3] ?? match[4];
          if (
            attributeValue !== undefined &&
            isAllowedAttribute(tagName, name, attributeValue)
          ) {
            attributes.set(name, attributeValue);
          }
        }

        if (
          tagName === "a" &&
          attributes.get("target")?.toLowerCase() === "_blank"
        ) {
          attributes.set("rel", "noopener noreferrer");
        }

        const serializedAttributes = Array.from(
          attributes,
          ([name, attributeValue]) =>
            ` ${name}="${escapeHtmlAttribute(attributeValue)}"`,
        ).join("");
        const selfClosing = /\/\s*$/.test(rawAttributes);

        return `<${tagName}${serializedAttributes}${selfClosing ? " /" : ""}>`;
      },
    );
}

function isAllowedAttribute(tagName: string, name: string, value: string) {
  if (!allowedAttributes[tagName]?.has(name)) return false;
  if (name === "data-iiif-image") return value === "true";

  return !((name === "href" || name === "src") && hasUnsafeUrl(value));
}

function hasUnsafeUrl(value: string) {
  const firstPathCharacter = value.search(/[/?#]/);
  const possibleScheme = value.slice(
    0,
    firstPathCharacter === -1 ? undefined : firstPathCharacter,
  );
  if (possibleScheme.includes("&")) return true;

  const colonIndex = value.indexOf(":");
  if (colonIndex === -1) return false;

  const scheme = value
    .slice(0, colonIndex)
    .replace(/[\u0000-\u0020]/g, "")
    .toLowerCase();

  return scheme.includes("&") || scheme === "javascript" || scheme === "data";
}

function escapeHtmlAttribute(value: string) {
  return value
    .replace(/&(?!(?:#\d+|#x[\da-f]+|[a-z][\w-]*);)/gi, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
