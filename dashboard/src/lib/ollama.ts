import { ChatOllama } from "@langchain/ollama";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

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

export async function askModel(system: string, payload: unknown, signal: AbortSignal, schema?: object) {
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
