import { ChatOllama } from "@langchain/ollama";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import * as openrouter from "../../production/openrouter.mjs";

type ErrorCode = "MODEL_UNAVAILABLE" | "MODEL_NOT_INSTALLED" | "MODEL_TIMEOUT" | "MODEL_FAILED" | "MALFORMED_OUTPUT" | "CANCELLED" | "STRUCTURED_OUTPUT_UNSUPPORTED";
export class ModelError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

export const modelName = () => process.env.OLLAMA_MODEL || "qwen3:8b";
const baseUrl = () => (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");

export async function checkModel(signal: AbortSignal) {
  try {
    const response = await fetch(baseUrl() + "/api/tags", {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    });
    if (!response.ok) throw new ModelError("MODEL_UNAVAILABLE");
    const { models } = await response.json() as { models: { name: string }[] };
    const name = modelName();
    if (!models.some(model => model.name === name || model.name === name + ":latest")) {
      throw new ModelError("MODEL_NOT_INSTALLED");
    }
  } catch (error) {
    if (signal.aborted) throw new ModelError("CANCELLED");
    throw error instanceof ModelError ? error : new ModelError("MODEL_UNAVAILABLE");
  }
}

// Provider routing. OpenRouter is allowed only for these tasks; bulk work (understanding, OCR, transcription) stays local.
export type ModelTask = "intelligence" | "review" | "community" | "discover" | "health";
const PAID_TASKS: ReadonlySet<ModelTask> = new Set(["intelligence", "review"]);
export type AskOptions = { provider?: "ollama" | "openrouter"; task?: ModelTask; images?: string[] };

export function providerFor(task?: ModelTask, override?: AskOptions["provider"]) {
  const wanted = override ?? (task ? process.env["LLM_PROVIDER_" + task.toUpperCase()] : undefined) ?? process.env.LLM_PROVIDER ?? "ollama";
  return wanted === "openrouter" && task && PAID_TASKS.has(task) ? "openrouter" : "ollama";
}

let chosen: Promise<{ text: openrouter.ChatModel | null; vision: openrouter.ChatModel | null }> | undefined;
// Picked once per process: a pinned OPENROUTER_<KIND>_MODEL, else the cheapest under OPENROUTER_<KIND>_CEILING ($/M out).
function models() {
  chosen ??= openrouter.listModels().then(all => ({
    text: openrouter.resolveModel("text", all) ?? openrouter.pickModel(all, "text", Number(process.env.OPENROUTER_TEXT_CEILING || 0.5)),
    vision: openrouter.resolveModel("vision", all) ?? openrouter.pickModel(all, "vision", Number(process.env.OPENROUTER_VISION_CEILING || 1)),
  }));
  return chosen;
}

async function askOpenRouter(system: string, input: string, signal: AbortSignal, schema: object | undefined, images: string[]) {
  const timeout = AbortSignal.timeout(90000);
  try {
    const kind = images.length ? "vision" : "text";
    const model = (await models())[kind];
    if (!model) throw new ModelError("MODEL_NOT_INSTALLED");
    const result = await openrouter.chat({ category: kind, model, system, user: input, images, schema,
      maxTokens: schema ? 1800 : 1000, signal: AbortSignal.any([signal, timeout]) });
    if ("dryRun" in result) throw new ModelError("MODEL_UNAVAILABLE");
    if (!result.text) throw new ModelError("MALFORMED_OUTPUT");
    return result.text;
  } catch (error) {
    if (signal.aborted) throw new ModelError("CANCELLED");
    if (timeout.aborted) throw new ModelError("MODEL_TIMEOUT");
    if (error instanceof ModelError) throw error;
    if (error instanceof openrouter.SpendError && error.code === "TRUNCATED") throw new ModelError("MALFORMED_OUTPUT");
    throw new ModelError(error instanceof openrouter.SpendError ? "MODEL_UNAVAILABLE" : "MODEL_FAILED");
  }
}

export async function askModel(system: string, payload: unknown, signal: AbortSignal, schema?: object, options: AskOptions = {}) {
  if (providerFor(options.task, options.provider) === "openrouter") {
    const input = JSON.stringify(payload);
    if (Buffer.byteLength(input) > 15000) throw new ModelError("MODEL_FAILED");
    return askOpenRouter(system, input, signal, schema, options.images ?? []);
  }
  const timeout = AbortSignal.timeout(90000);
  const model = new ChatOllama({
    baseUrl: baseUrl(), model: modelName(), temperature: 0.2, think: false,
    numPredict: schema ? 1800 : 1000, numCtx: 8192, maxRetries: 0,
    ...(schema ? { format: schema } : {}),
  });
  // Keep enough context for the system message and completion without cutting JSON.
  const input = JSON.stringify(payload);
  if (Buffer.byteLength(input) > 15000) throw new ModelError("MODEL_FAILED");
  try {
    const result = await model.invoke(
      [new SystemMessage(system), new HumanMessage(input)],
      { signal: AbortSignal.any([signal, timeout]) },
    );
    const answer = typeof result.content === "string" ? result.content.trim() : "";
    if (!answer || result.response_metadata.done_reason === "length") {
      throw new ModelError("MALFORMED_OUTPUT");
    }
    return answer;
  } catch (error) {
    if (signal.aborted) throw new ModelError("CANCELLED");
    if (timeout.aborted) throw new ModelError("MODEL_TIMEOUT");
    if (error instanceof ModelError) throw error;
    if (schema && error instanceof Error && /(?:invalid|unsupported).*format/i.test(error.message)) {
      throw new ModelError("STRUCTURED_OUTPUT_UNSUPPORTED");
    }
    throw new ModelError("MODEL_FAILED");
  }
}
