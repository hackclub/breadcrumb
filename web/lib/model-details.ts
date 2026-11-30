import { z } from "zod";

const modelSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  context_length: z.number().nullable().optional(),
  architecture: z
    .object({
      input_modalities: z.array(z.string()).optional(),
      output_modalities: z.array(z.string()).optional(),
    })
    .optional(),
  pricing: z
    .object({
      prompt: z.string().optional(),
      completion: z.string().optional(),
      input_cache_read: z.string().optional(),
      input_cache_write: z.string().optional(),
    })
    .optional(),
  top_provider: z.object({ max_completion_tokens: z.number().nullable().optional() }).optional(),
  supported_parameters: z.array(z.string()).optional(),
});
export type ModelDetails = z.infer<typeof modelSchema>;
const catalogSchema = z.object({ data: z.array(modelSchema) });
const normalize = (id: string) => id.toLowerCase().replace(/\./g, "-");

/** Match exact IDs first; never confuse a free, fast, or batch variant with its base. */
export function findModel(models: ModelDetails[], id: string) {
  const exact = models.find((model) => normalize(model.id) === normalize(id));
  if (exact) return exact;
  const name = id.split("/").at(-1)!;
  const provider = id.includes("/") ? id.slice(0, id.lastIndexOf("/")) : null;
  const match = (candidate: string) =>
    models.filter(
      (model) =>
        (!provider || model.id.startsWith(provider + "/")) &&
        normalize(model.id.split("/").at(-1)!) === normalize(candidate),
    );
  const direct = match(name);
  if (direct.length === 1) return direct[0];
  // First-party dated snapshots use the family's current catalog entry as a fallback.
  const undated = name.replace(/-(\d{8}|\d{4}-\d{2}-\d{2})$/, "");
  if (undated !== name) {
    const family = match(undated);
    if (family.length === 1) return family[0];
  }
  return null;
}

let catalog: { expires: number; request: Promise<ModelDetails[]> } | null = null;
export async function loadModelDetails(id: string) {
  if (!catalog || Date.now() >= catalog.expires) {
    // Fetch the public catalog only: no usage, account identifiers, or API keys leave the app.
    const request = fetch("https://openrouter.ai/api/v1/models", {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(10000),
    }).then(async (response) => {
      if (!response.ok) throw Error("Model details unavailable");
      return catalogSchema.parse(await response.json()).data;
    });
    catalog = { expires: Date.now() + 3600000, request };
    request.catch(() => {
      if (catalog?.request === request) catalog = null;
    });
  }
  return findModel(await catalog.request, id);
}

export function perMillion(value: string | undefined) {
  if (value === undefined || value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number * 1e6 : null;
}
