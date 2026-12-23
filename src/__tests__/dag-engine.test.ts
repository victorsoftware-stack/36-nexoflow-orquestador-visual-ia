import { describe, it, expect } from "vitest";
import { validateWorkflowGraph } from "@/engine/validator";
import { executeWorkflowGraph } from "@/engine/executor";
import { interpolateString } from "@/engine/interpolation";
import { SYSTEM_TEMPLATES } from "@/db/templates";
import type { WorkflowGraph } from "@/engine/types";

describe("DAG Validator & Execution Engine", () => {
  it("rejects cyclic graphs (2-node and 3-node cycles)", () => {
    const cyclicGraph: WorkflowGraph = {
      nodes: [
        {
          id: "t1",
          type: "trigger_manual",
          position: { x: 0, y: 0 },
          data: { label: "Start", config: {} },
        },
        {
          id: "a",
          type: "logic_template",
          position: { x: 100, y: 0 },
          data: { label: "A", config: { template: "{{b.output}}" } },
        },
        {
          id: "b",
          type: "logic_template",
          position: { x: 200, y: 0 },
          data: { label: "B", config: { template: "{{a.output}}" } },
        },
      ],
      edges: [
        { id: "e1", source: "t1", target: "a" },
        { id: "e2", source: "a", target: "b" },
        { id: "e3", source: "b", target: "a" },
      ],
    };

    const res = validateWorkflowGraph(cyclicGraph);
    expect(res.valid).toBe(false);
    expect(res.errors.join(" ")).toMatch(/cycle/i);
  });

  it("rejects graphs exceeding maximum node limit (25 nodes)", () => {
    const nodes = Array.from({ length: 26 }, (_, i) => ({
      id: `n_${i}`,
      type: i === 0 ? ("trigger_manual" as const) : ("logic_template" as const),
      position: { x: i * 100, y: 0 },
      data: { label: `Node ${i}`, config: { template: "ok" } },
    }));
    const res = validateWorkflowGraph({ nodes, edges: [] });
    expect(res.valid).toBe(false);
  });

  it("interpolates variables safely and blocks prototype pollution segments", () => {
    const scope = {
      input: { message: "Hola", nested: { count: 42 } },
      node_1: { output: "Completado" },
    };
    expect(
      interpolateString("{{input.message}} - {{node_1.output}} ({{input.nested.count}})", scope)
    ).toBe("Hola - Completado (42)");

    expect(
      interpolateString("{{input.__proto__.polluted}} {{input.constructor.name}}", scope)
    ).toBe(" ");
  });

  it("executes Support Ticket Router template and skips inactive branch", async () => {
    const tpl = SYSTEM_TEMPLATES.find((t) => t.slug === "support-ticket-router")!;
    const graph = tpl.graphJson as unknown as WorkflowGraph;

    const result = await executeWorkflowGraph({
      runId: "test-run-1",
      graph,
      input: {
        customerName: "Carlos",
        message: "Error urgente en facturación, el cobro falló.",
      },
      providerMode: "MOCK",
    });

    expect(result.status).toBe("COMPLETED");
    expect(result.totalTokens).toBeGreaterThan(0);

    const urgentTrace = result.traces.find((t) => t.nodeId === "llm_urgent");
    const generalTrace = result.traces.find((t) => t.nodeId === "llm_general");
    const outputTrace = result.traces.find((t) => t.nodeId === "output_1");

    expect(urgentTrace?.status).toBe("COMPLETED");
    expect(generalTrace?.status).toBe("SKIPPED");
    expect(outputTrace?.status).toBe("COMPLETED");
    expect(String((outputTrace?.output as Record<string, unknown>)?.markdown)).toContain(
      "urgent"
    );
  });

  it("executes JSON Extractor + Summarizer template with Zod validation", async () => {
    const tpl = SYSTEM_TEMPLATES.find(
      (t) => t.slug === "json-extractor-executive-brief"
    )!;
    const result = await executeWorkflowGraph({
      runId: "test-run-2",
      graph: tpl.graphJson as unknown as WorkflowGraph,
      input: { message: "Solicitud urgente de migración cloud." },
      providerMode: "MOCK",
    });

    expect(result.status).toBe("COMPLETED");
    const extractTrace = result.traces.find((t) => t.nodeId === "extract_1");
    expect(extractTrace?.status).toBe("COMPLETED");
    const extractedData = (extractTrace?.output as Record<string, unknown>)
      ?.data as Record<string, unknown>;
    expect(extractedData.urgency).toBe("high");
  });

  it("executes IF/Switch conditional template and routes false branch properly", async () => {
    const tpl = SYSTEM_TEMPLATES.find(
      (t) => t.slug === "hybrid-template-conditional-flow"
    )!;
    const result = await executeWorkflowGraph({
      runId: "test-run-3",
      graph: tpl.graphJson as unknown as WorkflowGraph,
      input: { priority: "low", message: "Consulta informativa" },
      providerMode: "MOCK",
    });

    expect(result.status).toBe("COMPLETED");
    expect(result.traces.find((t) => t.nodeId === "tpl_high")?.status).toBe(
      "SKIPPED"
    );
    expect(result.traces.find((t) => t.nodeId === "tpl_low")?.status).toBe(
      "COMPLETED"
    );
  });

  it("propagates node failure and skips downstream nodes when onError is stop", async () => {
    const graph: WorkflowGraph = {
      nodes: [
        {
          id: "t1",
          type: "trigger_manual",
          position: { x: 0, y: 0 },
          data: { label: "Start", config: {} },
        },
        {
          id: "http_bad",
          type: "action_http_request",
          position: { x: 200, y: 0 },
          data: {
            label: "Blocked SSRF",
            onError: "stop",
            config: {
              url: "http://169.254.169.254/latest/meta-data/",
              method: "GET",
            },
          },
        },
        {
          id: "out_1",
          type: "action_markdown_output",
          position: { x: 400, y: 0 },
          data: { label: "Out", config: { template: "{{http_bad.output}}" } },
        },
      ],
      edges: [
        { id: "e1", source: "t1", target: "http_bad" },
        { id: "e2", source: "http_bad", target: "out_1" },
      ],
    };

    const result = await executeWorkflowGraph({
      runId: "test-run-ssrf-fail",
      graph,
      input: {},
      providerMode: "MOCK",
    });

    expect(result.status).toBe("FAILED");
    expect(result.errorMessage).toMatch(/SSRF Guard Blocked/i);
    expect(result.traces.find((t) => t.nodeId === "http_bad")?.status).toBe(
      "FAILED"
    );
    expect(result.traces.find((t) => t.nodeId === "out_1")?.status).toBe(
      "SKIPPED"
    );
  });
});
