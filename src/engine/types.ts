export type NodeCategory = "trigger" | "ai" | "logic" | "action";

export type NodeType =
  // Triggers (3)
  | "trigger_manual"
  | "trigger_form"
  | "trigger_webhook"
  // AI Nodes (4)
  | "ai_llm_chat"
  | "ai_json_extractor"
  | "ai_classifier_router"
  | "ai_summarizer"
  // Logic & Data (4)
  | "logic_if_switch"
  | "logic_template"
  | "logic_transform"
  | "logic_merge"
  // Actions (2)
  | "action_http_request"
  | "action_markdown_output";

export interface WorkflowNodeData {
  label: string;
  description?: string;
  config: Record<string, unknown>;
  onError?: "stop" | "continue";
  retryCount?: number;
  timeoutMs?: number;
}

export interface WorkflowNode {
  id: string;
  type: NodeType;
  position: { x: number; y: number };
  data: WorkflowNodeData;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface NodeExecutionTrace {
  nodeId: string;
  nodeType: NodeType;
  nodeLabel: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "SKIPPED";
  input: unknown;
  output: unknown;
  errorMessage?: string;
  durationMs: number;
  estimatedTokens: number;
  executionOrder: number;
  activeBranch?: string;
  startedAt: string;
  finishedAt: string;
}

export type EngineEvent =
  | { type: "run:started"; runId: string; totalNodes: number; timestamp: string }
  | {
      type: "node:started";
      nodeId: string;
      nodeType: NodeType;
      nodeLabel: string;
      timestamp: string;
    }
  | {
      type: "node:completed";
      trace: NodeExecutionTrace;
    }
  | {
      type: "node:skipped";
      trace: NodeExecutionTrace;
    }
  | {
      type: "node:failed";
      trace: NodeExecutionTrace;
    }
  | {
      type: "run:completed";
      runId: string;
      status: "COMPLETED" | "FAILED";
      durationMs: number;
      totalTokens: number;
      output: Record<string, unknown>;
      errorMessage?: string;
      timestamp: string;
    };

export interface NodeCatalogItem {
  type: NodeType;
  category: NodeCategory;
  nameEs: string;
  nameEn: string;
  descriptionEs: string;
  descriptionEn: string;
  outputs: string[];
  defaultConfig: Record<string, unknown>;
}

export const NODE_CATALOG: NodeCatalogItem[] = [
  {
    type: "trigger_manual",
    category: "trigger",
    nameEs: "Disparador Manual",
    nameEn: "Manual Trigger",
    descriptionEs: "Inicia el flujo manualmente con un payload JSON opcional.",
    descriptionEn: "Starts the workflow manually with an optional JSON payload.",
    outputs: ["default"],
    defaultConfig: {
      sampleInput: {
        message: "Hola NexoFlow, procesa esta solicitud de prueba.",
      },
    },
  },
  {
    type: "trigger_form",
    category: "trigger",
    nameEs: "Entrada de Formulario",
    nameEn: "Form Input",
    descriptionEs: "Captura campos estructurados de un formulario para iniciar el flujo.",
    descriptionEn: "Captures structured form fields to trigger the workflow.",
    outputs: ["default"],
    defaultConfig: {
      fields: [
        { name: "customerName", label: "Nombre", type: "text", required: true },
        { name: "subject", label: "Asunto", type: "text", required: true },
        { name: "message", label: "Mensaje", type: "textarea", required: true },
      ],
      sampleInput: {
        customerName: "María López",
        subject: "Error urgente en facturación",
        message: "No podemos descargar la factura del mes y el pago falló dos veces.",
      },
    },
  },
  {
    type: "trigger_webhook",
    category: "trigger",
    nameEs: "Disparador Webhook",
    nameEn: "Webhook Trigger",
    descriptionEs: "Recibe peticiones HTTP POST autenticadas por token.",
    descriptionEn: "Receives token-authenticated HTTP POST requests.",
    outputs: ["default"],
    defaultConfig: {
      sampleInput: {
        event: "ticket.created",
        priority: "high",
        payload: "Cliente reporta caída de servicio.",
      },
    },
  },
  {
    type: "ai_llm_chat",
    category: "ai",
    nameEs: "LLM / Chat IA",
    nameEn: "AI LLM / Chat",
    descriptionEs: "Genera respuestas con Gemini API o Mock separando instrucciones de sistema.",
    descriptionEn: "Generates responses via Gemini API or Mock with system prompt separation.",
    outputs: ["default"],
    defaultConfig: {
      model: "gemini-2.0-flash",
      systemPrompt:
        "Eres un asistente profesional conciso y preciso. Responde en español.",
      userPrompt: "{{input.message}}",
      temperature: 0.4,
      maxTokens: 512,
    },
  },
  {
    type: "ai_json_extractor",
    category: "ai",
    nameEs: "Extractor JSON (Zod)",
    nameEn: "JSON Extractor (Zod)",
    descriptionEs: "Extrae campos tipados de texto libre y valida la salida contra un esquema.",
    descriptionEn: "Extracts typed fields from free text and validates output against a schema.",
    outputs: ["default"],
    defaultConfig: {
      model: "gemini-2.0-flash",
      sourceText: "{{input.message}}",
      fields: [
        { name: "category", type: "string", description: "Categoría principal" },
        { name: "urgency", type: "string", description: "low, medium o high" },
        { name: "summary", type: "string", description: "Resumen en una frase" },
      ],
    },
  },
  {
    type: "ai_classifier_router",
    category: "ai",
    nameEs: "Clasificador / Router IA",
    nameEn: "AI Classifier / Router",
    descriptionEs: "Clasifica el texto en categorías y dirige la ejecución por la rama activa.",
    descriptionEn: "Classifies text into categories and routes execution to the matching branch.",
    outputs: ["urgent", "general"],
    defaultConfig: {
      model: "gemini-2.0-flash",
      inputText: "{{input.message}}",
      categories: ["urgent", "general"],
      instructions: "Clasifica como 'urgent' si menciona error crítico, caída, cobro o urgencia; de lo contrario 'general'.",
    },
  },
  {
    type: "ai_summarizer",
    category: "ai",
    nameEs: "Resumidor IA",
    nameEn: "AI Summarizer",
    descriptionEs: "Condensa textos extensos en puntos clave ejecutivos.",
    descriptionEn: "Condenses long text into executive bullet points.",
    outputs: ["default"],
    defaultConfig: {
      model: "gemini-2.0-flash",
      sourceText: "{{input.message}}",
      style: "bullets",
      maxWords: 120,
    },
  },
  {
    type: "logic_if_switch",
    category: "logic",
    nameEs: "Condicional IF / Switch",
    nameEn: "IF / Switch Condition",
    descriptionEs: "Evalúa reglas declarativas seguras (sin eval) y bifurca el flujo.",
    descriptionEn: "Evaluates safe declarative rules (no eval) and branches execution.",
    outputs: ["true", "false"],
    defaultConfig: {
      leftValue: "{{input.priority}}",
      operator: "eq",
      rightValue: "high",
    },
  },
  {
    type: "logic_template",
    category: "logic",
    nameEs: "Plantilla de Texto / JSON",
    nameEn: "Text / JSON Template",
    descriptionEs: "Compone prompts o payloads interpolando variables {{nodeId.output}}.",
    descriptionEn: "Composes prompts or payloads using {{nodeId.output}} interpolation.",
    outputs: ["default"],
    defaultConfig: {
      template: "Solicitud recibida: {{input.message}}",
      outputFormat: "text",
    },
  },
  {
    type: "logic_transform",
    category: "logic",
    nameEs: "Transformación Segura",
    nameEn: "Safe Data Transform",
    descriptionEs: "Aplica transformaciones declarativas de texto y campos JSON sin código arbitrario.",
    descriptionEn: "Applies declarative text and JSON field transforms without arbitrary code.",
    outputs: ["default"],
    defaultConfig: {
      sourceValue: "{{input.message}}",
      operation: "trim_and_normalize",
      fields: [],
    },
  },
  {
    type: "logic_merge",
    category: "logic",
    nameEs: "Fusión (Merge)",
    nameEn: "Merge Branches",
    descriptionEs: "Consolida los resultados de múltiples ramas entrantes en un único objeto.",
    descriptionEn: "Merges outputs from multiple incoming branches into a single object.",
    outputs: ["default"],
    defaultConfig: {
      mode: "combine_object",
    },
  },
  {
    type: "action_http_request",
    category: "action",
    nameEs: "Petición HTTP (Anti-SSRF)",
    nameEn: "HTTP Request (Anti-SSRF)",
    descriptionEs: "Realiza llamadas HTTPS públicas bloqueando IPs internas y metadatos.",
    descriptionEn: "Performs public HTTPS calls while blocking private IPs and metadata endpoints.",
    outputs: ["default"],
    defaultConfig: {
      url: "https://jsonplaceholder.typicode.com/todos/1",
      method: "GET",
      headers: {},
      bodyTemplate: "",
      credentialId: "",
      mockInMockMode: true,
    },
  },
  {
    type: "action_markdown_output",
    category: "action",
    nameEs: "Salida Formateada / Markdown",
    nameEn: "Formatted Markdown Output",
    descriptionEs: "Renderiza y sanitiza la respuesta final en Markdown limpio (anti-XSS).",
    descriptionEn: "Renders and sanitizes the final response as safe Markdown (anti-XSS).",
    outputs: ["default"],
    defaultConfig: {
      title: "Resultado del Flujo",
      template: "## Resultado\n\n{{input.message}}",
    },
  },
];

export const NODE_CATALOG_MAP: Record<NodeType, NodeCatalogItem> =
  NODE_CATALOG.reduce(
    (acc, item) => {
      acc[item.type] = item;
      return acc;
    },
    {} as Record<NodeType, NodeCatalogItem>
  );

export const TRIGGER_NODE_TYPES: ReadonlySet<NodeType> = new Set([
  "trigger_manual",
  "trigger_form",
  "trigger_webhook",
]);
