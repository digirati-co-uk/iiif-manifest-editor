// Until the parser supports configuring service serialization, strip only the
// redundant alias. Vault exports can share nested objects with editor state.
export function cleanImageServiceIds<T>(value: T): T {
  if (!value || typeof value !== "object") return value;

  const object = value as Record<string, unknown>;
  let result = object;
  for (const key of Object.keys(object)) {
    const child = object[key];
    const duplicate =
      key === "id" &&
      typeof child === "string" &&
      child === object["@id"] &&
      (object["@type"] ?? object.type) === "ImageService2";
    const cleaned = duplicate ? undefined : cleanImageServiceIds(child);
    if (!duplicate && Object.is(cleaned, child)) continue;

    // Copy only branches containing a duplicate, even for large manifests.
    if (result === object) result = Array.isArray(value) ? (value.slice() as unknown as typeof object) : { ...object };
    if (duplicate) delete result[key];
    else result[key] = cleaned;
  }
  return result as T;
}
