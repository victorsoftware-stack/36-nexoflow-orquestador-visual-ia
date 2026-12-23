const BLOCKED_SEGMENTS = new Set([
  "__proto__",
  "prototype",
  "constructor",
  "__defineGetter__",
  "__defineSetter__",
  "__lookupGetter__",
  "__lookupSetter__",
]);

export function resolvePathSafe(
  root: Record<string, unknown>,
  dotPath: string
): unknown {
  const segments = dotPath
    .trim()
    .split(".")
    .filter((s) => s.length > 0);

  let current: unknown = root;
  for (const segment of segments) {
    if (BLOCKED_SEGMENTS.has(segment)) {
      return undefined;
    }
    if (current === null || current === undefined) {
      return undefined;
    }
    if (typeof current !== "object") {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, segment)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

const TEMPLATE_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

export function interpolateString(
  template: string,
  scope: Record<string, unknown>
): string {
  return template.replace(TEMPLATE_REGEX, (_match, path: string) => {
    const value = resolvePathSafe(scope, path);
    if (value === undefined || value === null) return "";
    if (typeof value === "object") {
      try {
        return JSON.stringify(value);
      } catch {
        return "";
      }
    }
    return String(value);
  });
}

export function interpolateValue(
  value: unknown,
  scope: Record<string, unknown>
): unknown {
  if (typeof value === "string") {
    // If the entire string is a single {{path}}, preserve non-string value when useful?
    // For strings/prompts, return interpolated string.
    return interpolateString(value, scope);
  }
  if (Array.isArray(value)) {
    return value.map((item) => interpolateValue(item, scope));
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (BLOCKED_SEGMENTS.has(k)) continue;
      out[k] = interpolateValue(v, scope);
    }
    return out;
  }
  return value;
}
