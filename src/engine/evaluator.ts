export type ConditionOperator =
  | "eq"
  | "neq"
  | "contains"
  | "not_contains"
  | "starts_with"
  | "ends_with"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "is_empty"
  | "is_not_empty";

export interface ConditionRule {
  leftValue: string;
  operator: ConditionOperator;
  rightValue?: string;
}

/**
 * Pure declarative condition evaluator — ZERO eval(), ZERO new Function().
 */
export function evaluateCondition(rule: ConditionRule): boolean {
  const left = (rule.leftValue ?? "").trim();
  const right = (rule.rightValue ?? "").trim();

  switch (rule.operator) {
    case "eq":
      return left.toLowerCase() === right.toLowerCase();
    case "neq":
      return left.toLowerCase() !== right.toLowerCase();
    case "contains":
      return left.toLowerCase().includes(right.toLowerCase());
    case "not_contains":
      return !left.toLowerCase().includes(right.toLowerCase());
    case "starts_with":
      return left.toLowerCase().startsWith(right.toLowerCase());
    case "ends_with":
      return left.toLowerCase().endsWith(right.toLowerCase());
    case "gt":
      return Number(left) > Number(right);
    case "gte":
      return Number(left) >= Number(right);
    case "lt":
      return Number(left) < Number(right);
    case "lte":
      return Number(left) <= Number(right);
    case "is_empty":
      return left.length === 0;
    case "is_not_empty":
      return left.length > 0;
    default:
      return false;
  }
}

export type TransformOperation =
  | "trim_and_normalize"
  | "uppercase"
  | "lowercase"
  | "json_parse"
  | "pick_fields"
  | "word_count"
  | "extract_lines";

/**
 * Declarative safe data transformation — ZERO arbitrary code execution.
 */
export function applySafeTransform(
  operation: TransformOperation,
  sourceValue: unknown,
  options: { fields?: string[] } = {}
): Record<string, unknown> {
  const asString =
    typeof sourceValue === "string"
      ? sourceValue
      : JSON.stringify(sourceValue ?? "");

  switch (operation) {
    case "trim_and_normalize": {
      const normalized = asString.replace(/\s+/g, " ").trim();
      return { output: normalized, length: normalized.length };
    }
    case "uppercase": {
      const upper = asString.toUpperCase();
      return { output: upper };
    }
    case "lowercase": {
      const lower = asString.toLowerCase();
      return { output: lower };
    }
    case "word_count": {
      const words = asString
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 0);
      return { output: words.length, words: words.length, chars: asString.length };
    }
    case "extract_lines": {
      const lines = asString
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      return { output: lines.join(" | "), lines, count: lines.length };
    }
    case "json_parse": {
      try {
        const parsed = JSON.parse(asString) as unknown;
        return { output: parsed, parsed: true };
      } catch {
        return { output: asString, parsed: false };
      }
    }
    case "pick_fields": {
      let obj: Record<string, unknown> = {};
      if (typeof sourceValue === "object" && sourceValue !== null) {
        obj = sourceValue as Record<string, unknown>;
      } else {
        try {
          const parsed = JSON.parse(asString);
          if (typeof parsed === "object" && parsed !== null) {
            obj = parsed as Record<string, unknown>;
          }
        } catch {
          obj = { value: asString };
        }
      }
      const picked: Record<string, unknown> = {};
      const allowed = (options.fields ?? []).filter(
        (f) => f && f !== "__proto__" && f !== "constructor" && f !== "prototype"
      );
      for (const field of allowed) {
        if (Object.prototype.hasOwnProperty.call(obj, field)) {
          picked[field] = obj[field];
        }
      }
      return { output: picked, data: picked };
    }
    default:
      return { output: asString };
  }
}
