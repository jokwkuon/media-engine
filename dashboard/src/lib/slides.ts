import { z } from "zod";

const color = z.string().regex(/^#[a-f0-9]{6}$/i);
export const slideFormatSchema = z.enum(["vertical", "portrait"]);
export const slideHeight = (format: z.infer<typeof slideFormatSchema>) => format === "vertical" ? 1920 : 1350;
const layerSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["text", "shape", "image"]),
  x: z.number().min(0).max(1080),
  y: z.number().min(0).max(1920),
  w: z.number().min(16).max(1080),
  h: z.number().min(16).max(1920),
  color,
  text: z.string().max(2000),
  fontSize: z.number().min(12).max(240),
  align: z.enum(["left", "center", "right"]),
  weight: z.union([z.literal(400), z.literal(700)]),
  asset: z.string().regex(/^[a-z\d_-][a-z\d._-]{0,159}$/i).optional(),
}).refine(layer => layer.kind === "image" ? !!layer.asset : !layer.asset, "Invalid asset reference");
const slideSchema = z.object({ id: z.uuid(), background: color, layers: z.array(layerSchema).max(60) });
export type Layer = z.infer<typeof layerSchema>;
export type Slide = z.infer<typeof slideSchema>;

export const slideDocumentSchema = z.object({
  format: slideFormatSchema,
  slides: z.array(slideSchema).min(1).max(35),
}).superRefine(({ format, slides }, ctx) => {
  if (new Set(slides.map(slide => slide.id)).size !== slides.length) {
    ctx.addIssue({ code: "custom", message: "Slide IDs must be unique" });
  }
  for (const slide of slides) {
    if (new Set(slide.layers.map(layer => layer.id)).size !== slide.layers.length) {
      ctx.addIssue({ code: "custom", message: "Layer IDs must be unique within a slide" });
    }
    if (slide.layers.some(layer => layer.x + layer.w > 1080 || layer.y + layer.h > slideHeight(format))) {
      ctx.addIssue({ code: "custom", message: "Layer extends beyond the slide" });
    }
  }
  if (new TextEncoder().encode(JSON.stringify(slides)).byteLength > 900000) {
    ctx.addIssue({ code: "custom", message: "Slide document exceeds 900 KB" });
  }
});
