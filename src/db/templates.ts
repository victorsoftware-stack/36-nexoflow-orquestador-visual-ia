import type { StoredWorkflowGraph } from "./schema";

export interface SystemTemplateDef {
  slug: string;
  category: string;
  nameEs: string;
  nameEn: string;
  descriptionEs: string;
  descriptionEn: string;
  graphJson: StoredWorkflowGraph;
}

export const SYSTEM_TEMPLATES: SystemTemplateDef[] = [
  {
    slug: "support-ticket-router",
    category: "support",
    nameEs: "Clasificador y Respuesta de Tickets de Soporte",
    nameEn: "Support Ticket Classifier & Auto-Responder",
    descriptionEs:
      "Recibe un ticket desde formulario, lo clasifica con IA en urgente o general, bifurca la ruta y genera una respuesta formateada en Markdown.",
    descriptionEn:
      "Captures a form ticket, classifies it with AI as urgent or general, branches execution, and outputs a formatted Markdown response.",
    graphJson: {
      nodes: [
        {
          id: "trigger_1",
          type: "trigger_form",
          position: { x: 40, y: 180 },
          data: {
            label: "Formulario de Ticket",
            config: {
              fields: [
                { name: "customerName", label: "Cliente", type: "text", required: true },
                { name: "message", label: "Mensaje", type: "textarea", required: true },
              ],
              sampleInput: {
                customerName: "Ana García",
                message: "Error urgente en facturación: el cobro falló dos veces.",
              },
            },
          },
        },
        {
          id: "classifier_1",
          type: "ai_classifier_router",
          position: { x: 320, y: 180 },
          data: {
            label: "Clasificador IA",
            config: {
              model: "gemini-2.0-flash",
              inputText: "{{trigger_1.output}}",
              categories: ["urgent", "general"],
              instructions:
                "Clasifica como 'urgent' si menciona error crítico, cobro o caída; de lo contrario 'general'.",
            },
          },
        },
        {
          id: "llm_urgent",
          type: "ai_llm_chat",
          position: { x: 640, y: 70 },
          data: {
            label: "Respuesta Prioritaria",
            config: {
              model: "gemini-2.0-flash",
              systemPrompt:
                "Redacta una respuesta empática de escalación inmediata Nivel 2.",
              userPrompt:
                "Cliente: {{trigger_1.customerName}}. Incidente urgente: {{trigger_1.output}}",
              temperature: 0.3,
              maxTokens: 300,
            },
          },
        },
        {
          id: "llm_general",
          type: "ai_llm_chat",
          position: { x: 640, y: 290 },
          data: {
            label: "Respuesta Estándar",
            config: {
              model: "gemini-2.0-flash",
              systemPrompt:
                "Redacta una respuesta clara y cordial para soporte general.",
              userPrompt:
                "Cliente: {{trigger_1.customerName}}. Consulta: {{trigger_1.output}}",
              temperature: 0.5,
              maxTokens: 300,
            },
          },
        },
        {
          id: "merge_1",
          type: "logic_merge",
          position: { x: 940, y: 180 },
          data: {
            label: "Consolidar Rama",
            config: { mode: "combine_object" },
          },
        },
        {
          id: "output_1",
          type: "action_markdown_output",
          position: { x: 1200, y: 180 },
          data: {
            label: "Salida Markdown",
            config: {
              title: "Resolución de Ticket",
              template:
                "**Categoría detectada:** `{{classifier_1.category}}`\n\n**Respuesta sugerida:**\n{{merge_1.output}}",
            },
          },
        },
      ],
      edges: [
        { id: "e1", source: "trigger_1", target: "classifier_1", sourceHandle: "default" },
        { id: "e2", source: "classifier_1", target: "llm_urgent", sourceHandle: "urgent", label: "urgent" },
        { id: "e3", source: "classifier_1", target: "llm_general", sourceHandle: "general", label: "general" },
        { id: "e4", source: "llm_urgent", target: "merge_1", sourceHandle: "default" },
        { id: "e5", source: "llm_general", target: "merge_1", sourceHandle: "default" },
        { id: "e6", source: "merge_1", target: "output_1", sourceHandle: "default" },
      ],
    },
  },
  {
    slug: "json-extractor-executive-brief",
    category: "data",
    nameEs: "Extractor JSON (Zod) + Resumen Ejecutivo",
    nameEn: "Structured JSON Extractor (Zod) + Executive Brief",
    descriptionEs:
      "Extrae campos estructurados y validados con Zod desde texto libre, normaliza datos de forma segura y genera un resumen ejecutivo.",
    descriptionEn:
      "Extracts Zod-validated JSON fields from unstructured text, safely normalizes data, and creates an executive summary.",
    graphJson: {
      nodes: [
        {
          id: "trigger_1",
          type: "trigger_manual",
          position: { x: 40, y: 160 },
          data: {
            label: "Entrada de Solicitud",
            config: {
              sampleInput: {
                message:
                  "El cliente Empresa Norte solicita migrar 12 flujos críticos antes del viernes con presupuesto de 4500 USD.",
              },
            },
          },
        },
        {
          id: "extract_1",
          type: "ai_json_extractor",
          position: { x: 320, y: 160 },
          data: {
            label: "Extractor JSON Zod",
            config: {
              model: "gemini-2.0-flash",
              sourceText: "{{trigger_1.output}}",
              fields: [
                { name: "category", type: "string", description: "Tipo de solicitud" },
                { name: "urgency", type: "string", description: "low, medium o high" },
                { name: "summary", type: "string", description: "Resumen breve" },
              ],
            },
          },
        },
        {
          id: "transform_1",
          type: "logic_transform",
          position: { x: 600, y: 160 },
          data: {
            label: "Normalizar Texto",
            config: {
              operation: "trim_and_normalize",
              sourceValue: "{{extract_1.summary}}",
            },
          },
        },
        {
          id: "summarize_1",
          type: "ai_summarizer",
          position: { x: 880, y: 160 },
          data: {
            label: "Resumidor IA",
            config: {
              model: "gemini-2.0-flash",
              sourceText:
                "Categoría: {{extract_1.category}} | Urgencia: {{extract_1.urgency}} | Detalle: {{transform_1.output}}",
              style: "bullets",
              maxWords: 100,
            },
          },
        },
        {
          id: "output_1",
          type: "action_markdown_output",
          position: { x: 1160, y: 160 },
          data: {
            label: "Informe Final",
            config: {
              title: "Informe Estructurado",
              template:
                "### Datos Validados (Zod)\n```json\n{{extract_1.output}}\n```\n\n{{summarize_1.output}}",
            },
          },
        },
      ],
      edges: [
        { id: "e1", source: "trigger_1", target: "extract_1", sourceHandle: "default" },
        { id: "e2", source: "extract_1", target: "transform_1", sourceHandle: "default" },
        { id: "e3", source: "transform_1", target: "summarize_1", sourceHandle: "default" },
        { id: "e4", source: "summarize_1", target: "output_1", sourceHandle: "default" },
      ],
    },
  },
  {
    slug: "hybrid-template-conditional-flow",
    category: "automation",
    nameEs: "Orquestador Condicional con Plantilla y Fusión",
    nameEn: "Conditional Orchestrator with Template & Merge",
    descriptionEs:
      "Evalúa prioridad con regla declarativa IF/Switch (sin eval), construye un prompt enriquecido, consulta IA y fusiona resultados.",
    descriptionEn:
      "Evaluates priority with declarative IF/Switch rules (no eval), builds an enriched prompt, runs AI, and merges outputs.",
    graphJson: {
      nodes: [
        {
          id: "trigger_1",
          type: "trigger_manual",
          position: { x: 40, y: 180 },
          data: {
            label: "Inicio Manual",
            config: {
              sampleInput: {
                priority: "high",
                message: "Lanzamiento de campaña Q4 para clientes enterprise.",
              },
            },
          },
        },
        {
          id: "if_1",
          type: "logic_if_switch",
          position: { x: 300, y: 180 },
          data: {
            label: "¿Prioridad Alta?",
            config: {
              leftValue: "{{trigger_1.priority}}",
              operator: "eq",
              rightValue: "high",
            },
          },
        },
        {
          id: "tpl_high",
          type: "logic_template",
          position: { x: 580, y: 80 },
          data: {
            label: "Plantilla Ejecutiva",
            config: {
              template: "[PRIORIDAD ALTA] Plan de acción inmediato para: {{trigger_1.message}}",
              outputFormat: "text",
            },
          },
        },
        {
          id: "tpl_low",
          type: "logic_template",
          position: { x: 580, y: 280 },
          data: {
            label: "Plantilla Estándar",
            config: {
              template: "[ESTÁNDAR] Seguimiento regular para: {{trigger_1.message}}",
              outputFormat: "text",
            },
          },
        },
        {
          id: "merge_1",
          type: "logic_merge",
          position: { x: 860, y: 180 },
          data: {
            label: "Unir Ramas",
            config: { mode: "combine_object" },
          },
        },
        {
          id: "llm_1",
          type: "ai_llm_chat",
          position: { x: 1120, y: 180 },
          data: {
            label: "Síntesis IA",
            config: {
              model: "gemini-2.0-flash",
              systemPrompt: "Genera 3 pasos accionables y claros.",
              userPrompt: "{{merge_1.output}}",
              temperature: 0.4,
              maxTokens: 350,
            },
          },
        },
        {
          id: "output_1",
          type: "action_markdown_output",
          position: { x: 1380, y: 180 },
          data: {
            label: "Documento Final",
            config: {
              title: "Plan Orquestado",
              template: "{{llm_1.output}}",
            },
          },
        },
      ],
      edges: [
        { id: "e1", source: "trigger_1", target: "if_1", sourceHandle: "default" },
        { id: "e2", source: "if_1", target: "tpl_high", sourceHandle: "true", label: "true" },
        { id: "e3", source: "if_1", target: "tpl_low", sourceHandle: "false", label: "false" },
        { id: "e4", source: "tpl_high", target: "merge_1", sourceHandle: "default" },
        { id: "e5", source: "tpl_low", target: "merge_1", sourceHandle: "default" },
        { id: "e6", source: "merge_1", target: "llm_1", sourceHandle: "default" },
        { id: "e7", source: "llm_1", target: "output_1", sourceHandle: "default" },
      ],
    },
  },
];
