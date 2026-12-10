export type Category = "video" | "text" | "vision";
export type ChatModel = { id: string; inPerM: number; outPerM: number; image: number };
export declare const CAPS: Readonly<Record<Category, number>>;
export declare const RESERVE_USD: number;
export declare const TOTAL_USD: number;
export declare const PER_CALL_MAX_USD: number;
export declare class SpendError extends Error { code: string; constructor(code: string, detail?: string); }
export declare function ledgerPath(): string;
export declare function isDryRun(): boolean;
export declare function readLedger(): Record<string, unknown>[];
export declare function record(entry: Record<string, unknown>): Record<string, unknown>;
export declare function spent(category: Category | null, rows?: Record<string, unknown>[]): number;
export declare function jobCost(job: string): number;
export declare function preflight(o: { category: Category; estimate: number; checkKey?: boolean }): Promise<{ ok: true; estimate: number }>;
export declare function keyStatus(): Promise<{ limit: number | null; limit_remaining: number | null; usage: number | null }>;
export declare function listModels(): Promise<unknown[]>;
export declare function pickModel(models: unknown[], kind: "text" | "vision", ceilingPerM: number): ChatModel | null;
export declare function resolveModel(kind: "text" | "vision", models: unknown[]): ChatModel | null;
export declare function estimateChat(model: ChatModel, o: { system: string; user: string; images?: number; maxTokens: number }): number;
export declare function chat(o: {
  category: Category; model: ChatModel; system: string; user: string; images?: string[]; schema?: object;
  maxTokens: number; signal?: AbortSignal; job?: string | null;
  onEvent?: (e: { operation: string; category: Category; cost: number }) => unknown;
}): Promise<{ text: string; cost: number; model: string } | { dryRun: true; estimate: number }>;
