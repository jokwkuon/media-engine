export interface RecipeRun {
  spec: Record<string, unknown> & { assets: { asset_id: string; sha256: string }[] };
  dir: string;
  owner?: string;
  brandSlug?: string;
  signal?: AbortSignal;
  onProgress?: (stage: string, percent: number) => Promise<void> | void;
}
export interface RecipeResult {
  export: { path: string; mime: string };
  previews: { path: string; mime: string; role: string; sha256?: string }[];
  report: Record<string, unknown>;
}
export function dataCarousel(run: RecipeRun): Promise<RecipeResult>;
export function showcaseCarousel(run: RecipeRun): Promise<RecipeResult>;
export function motivationalMotion(run: RecipeRun): Promise<RecipeResult>;
