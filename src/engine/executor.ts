import {
  TRIGGER_NODE_TYPES,
  type EngineEvent,
  type NodeExecutionTrace,
  type WorkflowGraph,
  type WorkflowNode,
} from "./types";
import { validateInputPayloadSize, validateWorkflowGraph } from "./validator";
import { interpolateString, interpolateValue } from "./interpolation";
import {
  applySafeTransform,
  evaluateCondition,
  type ConditionOperator,
  type TransformOperation,
} from "./evaluator";
import { executeGuardedHttpRequest } from "./http-guard";
import {
  buildZodSchemaForFields,
  createAIProvider,
  type AIProvider,
} from "./providers";
import { redactSecrets } from "@/lib/crypto";
import { sanitizeMarkdownOutput } from "@/lib/sanitize";

export interface ExecuteWorkflowOptions {
  runId: string;
  graph: WorkflowGraph;
  input: Record<string, unknown>;
  providerMode: "MOCK" | "GEMINI";
  geminiApiKey?: string;
  httpCredentials?: Record<string, string>;
  onEvent?: (event: EngineEvent) => void;
}

export interface ExecuteWorkflowResult {
  status: "COMPLETED" | "FAILED";
  traces: NodeExecutionTrace[];
  output: Record<string, unknown>;
  errorMessage?: string;
  durationMs: number;
  totalTokens: number;
}

const DEFAULT_NODE_TIMEOUT_MS = 12000;

async function runNodeHandler(
  node: WorkflowNode,
  scope: Record<string, unknown>,
  incomingOutputs: Record<string, unknown>,
  provider: AIProvider,
  httpCredentials: Record<string, string>
): Promise<{
  output: Record<string, unknown>;
  estimatedTokens: number;
  activeBranch?: string;
}> {
  const cfg = node.data.config ?? {};
  const timeoutMs = Math.min(
    node.data.timeoutMs ?? DEFAULT_NODE_TIMEOUT_MS,
    15000
  );

  switch (node.type) {
    case "trigger_manual":
    case "trigger_form":
    case "trigger_webhook": {
      const baseInput =
        (scope.input as Record<string, unknown>) ??
        (cfg.sampleInput as Record<string, unknown>) ??
        {};
      return {
        output: {
          output:
            typeof baseInput.message === "string"
              ? baseInput.message
              : JSON.stringify(baseInput),
          data: baseInput,
          ...baseInput,
        },
        estimatedTokens: 0,
      };
    }

    case "ai_llm_chat": {
      const systemPrompt = String(
        cfg.systemPrompt ??
          "You are a helpful AI workflow assistant. Follow system instructions strictly."
      );
      const userPrompt = interpolateString(
        String(cfg.userPrompt ?? "{{input.message}}"),
        scope
      );
      const res = await provider.generate(
        {
          taskKind: "chat",
          systemPrompt,
          userPrompt,
          model: String(cfg.model ?? "gemini-2.0-flash"),
          temperature: Number(cfg.temperature ?? 0.4),
          maxTokens: Number(cfg.maxTokens ?? 512),
        },
        timeoutMs
      );
      return {
        output: {
          output: sanitizeMarkdownOutput(res.text),
          provider: res.provider,
          model: res.model,
        },
        estimatedTokens: res.estimatedTokens,
      };
    }

    case "ai_json_extractor": {
      const sourceText = interpolateString(
        String(cfg.sourceText ?? "{{input.message}}"),
        scope
      );
      const fields = Array.isArray(cfg.fields)
        ? (cfg.fields as Array<{
            name: string;
            type: string;
            description?: string;
          }>)
        : [
            { name: "category", type: "string", description: "Category" },
            { name: "urgency", type: "string", description: "Urgency level" },
            { name: "summary", type: "string", description: "Short summary" },
          ];

      const fieldSpec = fields
        .map((f) => `- ${f.name} (${f.type}): ${f.description ?? ""}`)
        .join("\n");

      const res = await provider.generate(
        {
          taskKind: "extract_json",
          systemPrompt: `Extract a valid JSON object matching these exact fields:\n${fieldSpec}\nReturn ONLY raw JSON.`,
          userPrompt: sourceText,
          model: String(cfg.model ?? "gemini-2.0-flash"),
          jsonMode: true,
          extractFields: fields,
        },
        timeoutMs
      );

      const schema = buildZodSchemaForFields(fields);
      const validated = schema.parse(res.data ?? JSON.parse(res.text));

      return {
        output: {
          output: JSON.stringify(validated),
          data: validated,
          ...validated,
        },
        estimatedTokens: res.estimatedTokens,
      };
    }

    case "ai_classifier_router": {
      const inputText = interpolateString(
        String(cfg.inputText ?? "{{input.message}}"),
        scope
      );
      const categories = Array.isArray(cfg.categories)
        ? cfg.categories.map(String).filter(Boolean)
        : ["urgent", "general"];
      const instructions = String(
        cfg.instructions ??
          `Classify the user input into exactly one of: ${categories.join(", ")}.`
      );

      const res = await provider.generate(
        {
          taskKind: "classify",
          systemPrompt: `${instructions}\nReturn JSON: {"category": "<one of ${categories.join("|")}>", "confidence": 0.0-1.0, "rationale": "..."}`,
          userPrompt: inputText,
          model: String(cfg.model ?? "gemini-2.0-flash"),
          jsonMode: true,
          categories,
        },
        timeoutMs
      );

      const rawCategory = String(res.data?.category ?? categories[0] ?? "general");
      const matched =
        categories.find((c) => c.toLowerCase() === rawCategory.toLowerCase()) ??
        categories[0] ??
        "general";

      return {
        output: {
          output: matched,
          category: matched,
          confidence: Number(res.data?.confidence ?? 0.9),
          rationale: String(res.data?.rationale ?? ""),
        },
        estimatedTokens: res.estimatedTokens,
        activeBranch: matched,
      };
    }

    case "ai_summarizer": {
      const sourceText = interpolateString(
        String(cfg.sourceText ?? "{{input.message}}"),
        scope
      );
      const maxWords = Number(cfg.maxWords ?? 120);
      const style = String(cfg.style ?? "bullets");
      const res = await provider.generate(
        {
          taskKind: "summarize",
          systemPrompt: `Summarize the user text in ${style} style using at most ${maxWords} words.`,
          userPrompt: sourceText,
          model: String(cfg.model ?? "gemini-2.0-flash"),
        },
        timeoutMs
      );
      return {
        output: {
          output: sanitizeMarkdownOutput(res.text),
          provider: res.provider,
        },
        estimatedTokens: res.estimatedTokens,
      };
    }

    case "logic_if_switch": {
      const leftValue = interpolateString(String(cfg.leftValue ?? ""), scope);
      const rightValue = interpolateString(String(cfg.rightValue ?? ""), scope);
      const operator = (cfg.operator as ConditionOperator) ?? "eq";
      const matched = evaluateCondition({ leftValue, operator, rightValue });
      const branch = matched ? "true" : "false";
      return {
        output: {
          output: branch,
          matched,
          leftValue,
          operator,
          rightValue,
        },
        estimatedTokens: 0,
        activeBranch: branch,
      };
    }

    case "logic_template": {
      const template = String(cfg.template ?? "");
      const rendered = interpolateString(template, scope);
      if (cfg.outputFormat === "json") {
        try {
          const parsed = JSON.parse(rendered) as Record<string, unknown>;
          return {
            output: { output: rendered, data: parsed },
            estimatedTokens: 0,
          };
        } catch {
          return {
            output: { output: rendered, data: { text: rendered } },
            estimatedTokens: 0,
          };
        }
      }
      return {
        output: { output: rendered },
        estimatedTokens: 0,
      };
    }

    case "logic_transform": {
      const operation =
        (cfg.operation as TransformOperation) ?? "trim_and_normalize";
      const sourceValue = interpolateValue(cfg.sourceValue ?? "", scope);
      const fields = Array.isArray(cfg.fields) ? cfg.fields.map(String) : [];
      const transformed = applySafeTransform(operation, sourceValue, { fields });
      return {
        output: transformed,
        estimatedTokens: 0,
      };
    }

    case "logic_merge": {
      const mergedEntries = Object.entries(incomingOutputs);
      const combinedText = mergedEntries
        .map(([k, v]) => {
          const val =
            typeof v === "object" && v !== null && "output" in v
              ? String((v as Record<string, unknown>).output)
              : JSON.stringify(v);
          return `[${k}]: ${val}`;
        })
        .join("\n\n");

      return {
        output: {
          output: combinedText,
          merged: incomingOutputs,
          branchCount: mergedEntries.length,
        },
        estimatedTokens: 0,
      };
    }

    case "action_http_request": {
      const url = interpolateString(String(cfg.url ?? ""), scope);
      const method = (String(cfg.method ?? "GET").toUpperCase() as
        | "GET"
        | "POST"
        | "PUT"
        | "PATCH"
        | "DELETE");
      const rawHeaders =
        typeof cfg.headers === "object" && cfg.headers !== null
          ? (interpolateValue(cfg.headers, scope) as Record<string, string>)
          : {};
      const body = cfg.bodyTemplate
        ? interpolateString(String(cfg.bodyTemplate), scope)
        : undefined;

      // Always validate URL even in Mock mode so SSRF policy is strictly enforced
      if (provider.mode === "MOCK" && cfg.mockInMockMode !== false) {
        const { validateExternalHttpUrl } = await import("./http-guard");
        const check = await validateExternalHttpUrl(url);
        if (!check.allowed) {
          throw new Error(`SSRF Guard Blocked Request: ${check.reason}`);
        }
        return {
          output: {
            output: JSON.stringify({
              mocked: true,
              status: 200,
              url,
              method,
              data: { ok: true, message: "Mock HTTPS response" },
            }),
            status: 200,
            ok: true,
            data: { ok: true, message: "Mock HTTPS response" },
          },
          estimatedTokens: 0,
        };
      }

      const headers: Record<string, string> = { ...rawHeaders };
      const credId = String(cfg.credentialId ?? "");
      if (credId && httpCredentials[credId]) {
        headers["Authorization"] = `Bearer ${httpCredentials[credId]}`;
      }

      const response = await executeGuardedHttpRequest({
        url,
        method,
        headers,
        body,
        timeoutMs,
      });

      return {
        output: {
          output:
            typeof response.body === "string"
              ? response.body
              : JSON.stringify(response.body),
          status: response.status,
          ok: response.ok,
          data: response.body,
        },
        estimatedTokens: 0,
      };
    }

    case "action_markdown_output": {
      const title = interpolateString(String(cfg.title ?? ""), scope);
      const body = interpolateString(String(cfg.template ?? ""), scope);
      const rawMarkdown = title ? `# ${title}\n\n${body}` : body;
      const safeMarkdown = sanitizeMarkdownOutput(rawMarkdown);
      return {
        output: {
          output: safeMarkdown,
          markdown: safeMarkdown,
        },
        estimatedTokens: 0,
      };
    }
  }
}

export async function executeWorkflowGraph(
  options: ExecuteWorkflowOptions
): Promise<ExecuteWorkflowResult> {
  const startedMs = Date.now();
  const secretsToRedact = [
    ...(options.geminiApiKey ? [options.geminiApiKey] : []),
    ...Object.values(options.httpCredentials ?? {}),
  ];

  if (!validateInputPayloadSize(options.input)) {
    return {
      status: "FAILED",
      traces: [],
      output: {},
      errorMessage: "Input payload exceeds maximum allowed size (100 KB).",
      durationMs: Date.now() - startedMs,
      totalTokens: 0,
    };
  }

  const validation = validateWorkflowGraph(options.graph);
  if (!validation.valid) {
    return {
      status: "FAILED",
      traces: [],
      output: {},
      errorMessage: validation.errors.join(" | "),
      durationMs: Date.now() - startedMs,
      totalTokens: 0,
    };
  }

  const provider = createAIProvider(options.providerMode, options.geminiApiKey);
  const nodeMap = new Map(options.graph.nodes.map((n) => [n.id, n]));
  const incomingEdgesMap = new Map<string, typeof options.graph.edges>();

  for (const n of options.graph.nodes) {
    incomingEdgesMap.set(n.id, []);
  }
  for (const edge of options.graph.edges) {
    incomingEdgesMap.get(edge.target)?.push(edge);
  }

  options.onEvent?.({
    type: "run:started",
    runId: options.runId,
    totalNodes: validation.topologicalOrder.length,
    timestamp: new Date().toISOString(),
  });

  const scope: Record<string, unknown> = {
    input: options.input,
  };
  const nodeOutputs = new Map<string, Record<string, unknown>>();
  const nodeActiveBranch = new Map<string, string | undefined>();
  const nodeStatuses = new Map<string, NodeExecutionTrace["status"]>();
  const traces: NodeExecutionTrace[] = [];

  let totalTokens = 0;
  let runFailed = false;
  let runError: string | undefined;
  let lastOutput: Record<string, unknown> = {};

  for (let i = 0; i < validation.topologicalOrder.length; i++) {
    const nodeId = validation.topologicalOrder[i]!;
    const node = nodeMap.get(nodeId)!;
    const nodeStart = Date.now();
    const startedAt = new Date(nodeStart).toISOString();

    const incomingEdges = incomingEdgesMap.get(nodeId) ?? [];

    // Check whether this node should execute based on upstream edges & active branches
    let shouldSkip = false;
    const incomingOutputs: Record<string, unknown> = {};

    if (!TRIGGER_NODE_TYPES.has(node.type) && incomingEdges.length > 0) {
      let activeIncomingCount = 0;
      for (const edge of incomingEdges) {
        const srcStatus = nodeStatuses.get(edge.source);
        if (srcStatus !== "COMPLETED") continue;

        const srcBranch = nodeActiveBranch.get(edge.source);
        const edgeHandle = edge.sourceHandle ?? "default";
        if (srcBranch && edgeHandle !== "default" && edgeHandle !== srcBranch) {
          continue;
        }
        activeIncomingCount += 1;
        incomingOutputs[edge.source] = nodeOutputs.get(edge.source);
      }

      if (activeIncomingCount === 0) {
        shouldSkip = true;
      }
    }

    if (shouldSkip || runFailed) {
      const skippedTrace: NodeExecutionTrace = {
        nodeId: node.id,
        nodeType: node.type,
        nodeLabel: node.data.label,
        status: "SKIPPED",
        input: null,
        output: null,
        durationMs: 0,
        estimatedTokens: 0,
        executionOrder: i,
        startedAt,
        finishedAt: startedAt,
      };
      nodeStatuses.set(node.id, "SKIPPED");
      traces.push(skippedTrace);
      options.onEvent?.({ type: "node:skipped", trace: skippedTrace });
      continue;
    }

    options.onEvent?.({
      type: "node:started",
      nodeId: node.id,
      nodeType: node.type,
      nodeLabel: node.data.label,
      timestamp: startedAt,
    });

    const sanitizedInput = redactSecrets(
      {
        config: interpolateValue(node.data.config ?? {}, scope),
        incoming: incomingOutputs,
      },
      secretsToRedact
    );

    const maxAttempts = 1 + Math.min(node.data.retryCount ?? 0, 2);
    let lastErr: Error | null = null;
    let successResult: {
      output: Record<string, unknown>;
      estimatedTokens: number;
      activeBranch?: string;
    } | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        successResult = await runNodeHandler(
          node,
          scope,
          incomingOutputs,
          provider,
          options.httpCredentials ?? {}
        );
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 250 * attempt));
        }
      }
    }

    const finishedAt = new Date().toISOString();
    const durationMs = Date.now() - nodeStart;

    if (successResult) {
      const safeOutput = redactSecrets(successResult.output, secretsToRedact);
      scope[node.id] = safeOutput;
      nodeOutputs.set(node.id, safeOutput);
      nodeActiveBranch.set(node.id, successResult.activeBranch);
      nodeStatuses.set(node.id, "COMPLETED");
      totalTokens += successResult.estimatedTokens;
      lastOutput = safeOutput;

      const trace: NodeExecutionTrace = {
        nodeId: node.id,
        nodeType: node.type,
        nodeLabel: node.data.label,
        status: "COMPLETED",
        input: sanitizedInput,
        output: safeOutput,
        durationMs,
        estimatedTokens: successResult.estimatedTokens,
        executionOrder: i,
        activeBranch: successResult.activeBranch,
        startedAt,
        finishedAt,
      };
      traces.push(trace);
      options.onEvent?.({ type: "node:completed", trace });
    } else {
      const safeErrMsg = redactSecrets(
        lastErr?.message ?? "Unknown node execution error",
        secretsToRedact
      );
      nodeStatuses.set(node.id, "FAILED");

      const trace: NodeExecutionTrace = {
        nodeId: node.id,
        nodeType: node.type,
        nodeLabel: node.data.label,
        status: "FAILED",
        input: sanitizedInput,
        output: null,
        errorMessage: safeErrMsg,
        durationMs,
        estimatedTokens: 0,
        executionOrder: i,
        startedAt,
        finishedAt,
      };
      traces.push(trace);
      options.onEvent?.({ type: "node:failed", trace });

      if (node.data.onError !== "continue") {
        runFailed = true;
        runError = `Node "${node.data.label}" (${node.id}) failed: ${safeErrMsg}`;
      } else {
        const fallbackOutput = { output: "", error: safeErrMsg };
        scope[node.id] = fallbackOutput;
        nodeOutputs.set(node.id, fallbackOutput);
      }
    }
  }

  const totalDurationMs = Date.now() - startedMs;
  const finalStatus = runFailed ? "FAILED" : "COMPLETED";

  options.onEvent?.({
    type: "run:completed",
    runId: options.runId,
    status: finalStatus,
    durationMs: totalDurationMs,
    totalTokens,
    output: lastOutput,
    errorMessage: runError,
    timestamp: new Date().toISOString(),
  });

  return {
    status: finalStatus,
    traces,
    output: lastOutput,
    errorMessage: runError,
    durationMs: totalDurationMs,
    totalTokens,
  };
}

export async function executeSingleNodeTest(options: {
  node: WorkflowNode;
  mockScope: Record<string, unknown>;
  providerMode: "MOCK" | "GEMINI";
  geminiApiKey?: string;
}): Promise<NodeExecutionTrace> {
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const provider = createAIProvider(options.providerMode, options.geminiApiKey);
  const secrets = options.geminiApiKey ? [options.geminiApiKey] : [];

  try {
    const result = await runNodeHandler(
      options.node,
      options.mockScope,
      options.mockScope,
      provider,
      {}
    );
    return {
      nodeId: options.node.id,
      nodeType: options.node.type,
      nodeLabel: options.node.data.label,
      status: "COMPLETED",
      input: redactSecrets(options.mockScope, secrets),
      output: redactSecrets(result.output, secrets),
      durationMs: Date.now() - startedMs,
      estimatedTokens: result.estimatedTokens,
      executionOrder: 0,
      activeBranch: result.activeBranch,
      startedAt,
      finishedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      nodeId: options.node.id,
      nodeType: options.node.type,
      nodeLabel: options.node.data.label,
      status: "FAILED",
      input: redactSecrets(options.mockScope, secrets),
      output: null,
      errorMessage: redactSecrets(
        err instanceof Error ? err.message : String(err),
        secrets
      ),
      durationMs: Date.now() - startedMs,
      estimatedTokens: 0,
      executionOrder: 0,
      startedAt,
      finishedAt: new Date().toISOString(),
    };
  }
}
