import { z } from "zod";
import {
  TRIGGER_NODE_TYPES,
  type NodeType,
  type WorkflowGraph,
} from "./types";

export const MAX_NODES_PER_WORKFLOW = 25;
export const MAX_EDGES_PER_WORKFLOW = 60;
export const MAX_GRAPH_DEPTH = 15;
export const MAX_INPUT_PAYLOAD_BYTES = 100 * 1024; // 100 KB

const nodeTypeSchema = z.enum([
  "trigger_manual",
  "trigger_form",
  "trigger_webhook",
  "ai_llm_chat",
  "ai_json_extractor",
  "ai_classifier_router",
  "ai_summarizer",
  "logic_if_switch",
  "logic_template",
  "logic_transform",
  "logic_merge",
  "action_http_request",
  "action_markdown_output",
]);

export const workflowNodeSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9_-]+$/, "Node ID must be alphanumeric with _ or -"),
  type: nodeTypeSchema,
  position: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
  }),
  data: z.object({
    label: z.string().min(1).max(120),
    description: z.string().max(400).optional(),
    config: z.record(z.string(), z.unknown()).default({}),
    onError: z.enum(["stop", "continue"]).optional(),
    retryCount: z.number().int().min(0).max(2).optional(),
    timeoutMs: z.number().int().min(500).max(15000).optional(),
  }),
});

export const workflowEdgeSchema = z.object({
  id: z.string().min(1).max(120),
  source: z.string().min(1).max(80),
  target: z.string().min(1).max(80),
  sourceHandle: z.string().max(64).nullable().optional(),
  targetHandle: z.string().max(64).nullable().optional(),
  label: z.string().max(80).optional(),
});

export const workflowGraphSchema = z.object({
  nodes: z.array(workflowNodeSchema).min(1).max(MAX_NODES_PER_WORKFLOW),
  edges: z.array(workflowEdgeSchema).max(MAX_EDGES_PER_WORKFLOW),
});

export interface GraphValidationResult {
  valid: boolean;
  errors: string[];
  topologicalOrder: string[];
  depth: number;
}

export function validateWorkflowGraph(
  input: unknown
): GraphValidationResult {
  const parsed = workflowGraphSchema.safeParse(input);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map(
        (i) => `${i.path.join(".") || "graph"}: ${i.message}`
      ),
      topologicalOrder: [],
      depth: 0,
    };
  }

  const graph: WorkflowGraph = parsed.data;
  const errors: string[] = [];

  // Duplicate node IDs
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  if (nodeMap.size !== graph.nodes.length) {
    errors.push("Duplicate node IDs detected in workflow graph.");
  }

  // Trigger count check
  const triggers = graph.nodes.filter((n) =>
    TRIGGER_NODE_TYPES.has(n.type as NodeType)
  );
  if (triggers.length === 0) {
    errors.push("Workflow must include at least one trigger node.");
  } else if (triggers.length > 1) {
    errors.push("Workflow can contain at most one trigger node.");
  }

  // Validate edges refer to existing nodes and have no self-loops
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const n of graph.nodes) {
    adj.set(n.id, []);
    inDegree.set(n.id, 0);
  }

  for (const edge of graph.edges) {
    if (!nodeMap.has(edge.source)) {
      errors.push(`Edge ${edge.id} references unknown source node "${edge.source}".`);
      continue;
    }
    if (!nodeMap.has(edge.target)) {
      errors.push(`Edge ${edge.id} references unknown target node "${edge.target}".`);
      continue;
    }
    if (edge.source === edge.target) {
      errors.push(`Self-loop detected on node "${edge.source}".`);
      continue;
    }
    adj.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  if (errors.length > 0) {
    return { valid: false, errors, topologicalOrder: [], depth: 0 };
  }

  // Kahn's algorithm for cycle detection & topological order + longest path depth
  const queue: string[] = [];
  const level = new Map<string, number>();

  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      queue.push(id);
      level.set(id, 1);
    }
  }

  const topologicalOrder: string[] = [];
  let maxDepth = 0;

  while (queue.length > 0) {
    const current = queue.shift()!;
    topologicalOrder.push(current);
    const currentLevel = level.get(current) ?? 1;
    if (currentLevel > maxDepth) maxDepth = currentLevel;

    for (const neighbor of adj.get(current) ?? []) {
      const nextLevel = Math.max(level.get(neighbor) ?? 1, currentLevel + 1);
      level.set(neighbor, nextLevel);
      const nextDeg = (inDegree.get(neighbor) ?? 1) - 1;
      inDegree.set(neighbor, nextDeg);
      if (nextDeg === 0) {
        queue.push(neighbor);
      }
    }
  }

  if (topologicalOrder.length !== graph.nodes.length) {
    errors.push(
      "Cycle detected in workflow graph. Workflows must be Directed Acyclic Graphs (DAG)."
    );
    return { valid: false, errors, topologicalOrder: [], depth: maxDepth };
  }

  if (maxDepth > MAX_GRAPH_DEPTH) {
    errors.push(
      `Workflow depth (${maxDepth}) exceeds maximum allowed depth (${MAX_GRAPH_DEPTH}).`
    );
    return { valid: false, errors, topologicalOrder, depth: maxDepth };
  }

  return {
    valid: true,
    errors: [],
    topologicalOrder,
    depth: maxDepth,
  };
}

export function validateInputPayloadSize(payload: unknown): boolean {
  const serialized = JSON.stringify(payload ?? {});
  return Buffer.byteLength(serialized, "utf8") <= MAX_INPUT_PAYLOAD_BYTES;
}
