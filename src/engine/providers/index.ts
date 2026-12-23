import { z } from "zod";

export interface AIRequest {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  categories?: string[];
  extractFields?: Array<{ name: string; type: string; description?: string }>;
  taskKind: "chat" | "extract_json" | "classify" | "summarize";
}

export interface AIResponse {
  text: string;
  data?: Record<string, unknown>;
  estimatedTokens: number;
  provider: "MOCK" | "GEMINI";
  model: string;
}

export interface AIProvider {
  readonly mode: "MOCK" | "GEMINI";
  generate(request: AIRequest, timeoutMs: number): Promise<AIResponse>;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

/**
 * Deterministic Mock Provider for zero-cost local development, demos & CI tests.
 */
export class MockAIProvider implements AIProvider {
  readonly mode = "MOCK" as const;

  async generate(request: AIRequest): Promise<AIResponse> {
    const prompt = request.userPrompt.trim();
    const lower = prompt.toLowerCase();

    if (request.taskKind === "classify") {
      const categories =
        request.categories && request.categories.length > 0
          ? request.categories
          : ["urgent", "general"];

      const urgentSignals = [
        "urgent",
        "urgente",
        "error",
        "caída",
        "falló",
        "crítico",
        "critical",
        "outage",
        "factura",
        "billing",
        "high",
      ];
      const isUrgent = urgentSignals.some((w) => lower.includes(w));
      let chosen = categories[categories.length - 1] ?? "general";
      if (isUrgent) {
        chosen =
          categories.find((c) => /urgent|high|critical|escalat/i.test(c)) ??
          categories[0] ??
          "urgent";
      } else {
        chosen =
          categories.find((c) => /general|normal|low|standard/i.test(c)) ??
          categories[categories.length - 1] ??
          "general";
      }

      const data = {
        category: chosen,
        confidence: isUrgent ? 0.94 : 0.88,
        rationale: isUrgent
          ? "Se detectaron señales de urgencia o incidente operativo en el mensaje."
          : "El mensaje corresponde a una consulta estándar sin indicadores críticos.",
      };
      const text = JSON.stringify(data);
      return {
        text,
        data,
        estimatedTokens: estimateTokens(prompt + text),
        provider: "MOCK",
        model: "nexoflow-mock-v1",
      };
    }

    if (request.taskKind === "extract_json") {
      const fields = request.extractFields ?? [
        { name: "category", type: "string" },
        { name: "urgency", type: "string" },
        { name: "summary", type: "string" },
      ];
      const isUrgent = /(urgent|urgente|error|falló|crítico|high)/i.test(prompt);
      const extracted: Record<string, unknown> = {};

      for (const field of fields) {
        const fname = field.name.toLowerCase();
        if (field.type === "number") {
          const numMatch = prompt.match(/\d+(\.\d+)?/);
          extracted[field.name] = numMatch ? Number(numMatch[0]) : 1;
        } else if (field.type === "boolean") {
          extracted[field.name] = isUrgent;
        } else if (fname.includes("urg") || fname.includes("prior")) {
          extracted[field.name] = isUrgent ? "high" : "normal";
        } else if (fname.includes("cat") || fname.includes("type")) {
          extracted[field.name] = isUrgent ? "incident" : "inquiry";
        } else if (fname.includes("sum") || fname.includes("resum")) {
          extracted[field.name] = prompt.slice(0, 110);
        } else {
          extracted[field.name] = prompt.slice(0, 60) || "N/A";
        }
      }

      const text = JSON.stringify(extracted, null, 2);
      return {
        text,
        data: extracted,
        estimatedTokens: estimateTokens(prompt + text),
        provider: "MOCK",
        model: "nexoflow-mock-v1",
      };
    }

    if (request.taskKind === "summarize") {
      const clean = prompt.replace(/\s+/g, " ").trim();
      const snippet = clean.slice(0, 140);
      const text = [
        "### Resumen Ejecutivo (Mock IA)",
        `- **Tema central:** ${snippet}${clean.length > 140 ? "..." : ""}`,
        `- **Acción sugerida:** Revisar contexto y confirmar seguimiento con el equipo.`,
        `- **Estado:** Listo para entrega.`,
      ].join("\n");

      return {
        text,
        data: { summary: text },
        estimatedTokens: estimateTokens(prompt + text),
        provider: "MOCK",
        model: "nexoflow-mock-v1",
      };
    }

    // Default: chat
    const responseText = `[Mock IA] Respuesta generada para la solicitud: "${prompt.slice(0, 160)}". Se aplicaron las instrucciones del sistema y el flujo puede continuar al siguiente nodo.`;
    return {
      text: responseText,
      data: { reply: responseText },
      estimatedTokens: estimateTokens(
        request.systemPrompt + prompt + responseText
      ),
      provider: "MOCK",
      model: "nexoflow-mock-v1",
    };
  }
}

/**
 * Google Gemini API Provider (Free Tier / BYOK) with strict systemInstruction separation.
 */
export class GeminiAIProvider implements AIProvider {
  readonly mode = "GEMINI" as const;

  constructor(private readonly apiKey: string) {}

  async generate(request: AIRequest, timeoutMs: number): Promise<AIResponse> {
    const model = request.model || "gemini-2.0-flash";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: request.systemPrompt }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: request.userPrompt }],
            },
          ],
          generationConfig: {
            temperature: request.temperature ?? 0.3,
            maxOutputTokens: request.maxTokens ?? 512,
            ...(request.jsonMode
              ? { responseMimeType: "application/json" }
              : {}),
          },
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(
          `Gemini API error (${res.status}): ${errText.slice(0, 200)}`
        );
      }

      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
        usageMetadata?: { totalTokenCount?: number };
      };

      const text =
        json.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("")
          .trim() ?? "";

      const tokens =
        json.usageMetadata?.totalTokenCount ??
        estimateTokens(request.systemPrompt + request.userPrompt + text);

      let data: Record<string, unknown> | undefined;
      if (request.jsonMode) {
        try {
          const cleaned = text
            .replace(/^```json\s*/i, "")
            .replace(/```\s*$/i, "")
            .trim();
          data = JSON.parse(cleaned) as Record<string, unknown>;
        } catch {
          throw new Error("Gemini returned invalid JSON for structured node.");
        }
      }

      return {
        text,
        data,
        estimatedTokens: tokens,
        provider: "GEMINI",
        model,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function buildZodSchemaForFields(
  fields: Array<{ name: string; type: string }>
) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const field of fields) {
    if (!field.name) continue;
    if (field.type === "number") {
      shape[field.name] = z.coerce.number();
    } else if (field.type === "boolean") {
      shape[field.name] = z.coerce.boolean();
    } else {
      shape[field.name] = z.coerce.string();
    }
  }
  return z.object(shape);
}

export function createAIProvider(
  mode: "MOCK" | "GEMINI",
  geminiApiKey?: string
): AIProvider {
  if (mode === "GEMINI") {
    if (!geminiApiKey) {
      throw new Error(
        "Gemini API key is required for GEMINI mode. Add your key in the BYOK Vault or switch to MOCK mode."
      );
    }
    return new GeminiAIProvider(geminiApiKey);
  }
  return new MockAIProvider();
}
