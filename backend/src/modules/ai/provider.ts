import { z } from "zod";
import type { Environment } from "../../config/env.js";
import { AccessError } from "../users/service.js";

/** Ferramenta que a IA pode chamar durante a resposta. O servidor executa e valida cada chamada. */
export type AiTool = { name: string; description: string; parameters: Record<string, unknown>; run: (args: unknown) => Promise<unknown> };
export type AiInput = {
  instructions: string; input: string; variations?: boolean; adjustment?: boolean; reply?: boolean; proposalReply?: boolean;
  tools?: AiTool[];
  /** Confere a resposta final. Um texto devolvido volta à IA como correção, uma única vez. */
  review?: (text: string) => string | undefined;
};
export type AiProvider = { model: string; generate: (input: AiInput) => Promise<string> };

const MAX_TOOL_ROUNDS = 6;
const CALL_TIMEOUT_MS = 35_000;
// Precisa caber na reserva da conversa no simulador e no tempo do n8n.
const TOTAL_TIMEOUT_MS = 80_000;

const object = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
function format(input: AiInput) {
  const [name, schema] = input.proposalReply ? ["proposal_reply", object({
    intent: { type: "string", enum: ["accept", "decline", "change", "unclear", "other"] }, unconditional: { type: "boolean" }, evidence: { type: "string" }, other_request: { type: "string" },
  })] as const : input.reply ? ["reply", object({
    mensagem: { type: "string" }, passar_para_doutora: { type: "boolean" }, situacao: { type: "string" }, risco_de_vida: { type: "boolean" },
  })] as const : input.adjustment ? ["adjustment", object({ text: { type: "string" } })] as const
    : input.variations ? ["variations", object({ suggestions: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 3 } })] as const : [];
  return name ? { text: { format: { type: "json_schema", name, strict: true, schema } } } : {};
}

const outputSchema = z.object({ status: z.literal("completed"), output: z.array(z.looseObject({
  type: z.string(), content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })).nullish(),
  call_id: z.string().optional(), name: z.string().optional(), arguments: z.string().optional(),
})) });

async function runTool(tools: AiTool[], name: string | undefined, raw: string | undefined) {
  const tool = tools.find((item) => item.name === name);
  if (!tool) return { erro: "Ferramenta inexistente." };
  let args: unknown;
  try { args = JSON.parse(raw ?? ""); } catch { return { erro: "Argumentos inválidos. Corrija e chame de novo." }; }
  return tool.run(args);
}

export function createAiProvider(env: Environment, transport: typeof fetch = fetch): AiProvider | undefined {
  if (!env.OPENAI_API_KEY || !env.OPENAI_MODEL) return undefined;
  return { model: env.OPENAI_MODEL, async generate(input) {
    const tools = input.tools ?? [];
    const deadline = Date.now() + TOTAL_TIMEOUT_MS;
    const items: unknown[] = [{ role: "user", content: input.input }];
    let corrected = false;
    try {
      for (let round = 0; ; round++) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new Error("deadline");
        const response = await transport("https://api.openai.com/v1/responses", {
          method: "POST", signal: AbortSignal.timeout(Math.min(CALL_TIMEOUT_MS, remaining)), redirect: "error",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.OPENAI_API_KEY}` },
          body: JSON.stringify({ model: env.OPENAI_MODEL, store: false, instructions: input.instructions,
            input: items.length === 1 ? input.input : items, max_output_tokens: tools.length ? 4000 : 1800,
            tools: tools.map(({ name, description, parameters }) => ({ type: "function", name, description, parameters, strict: true })),
            // Esgotadas as consultas, a IA precisa responder com o que já tem.
            ...(tools.length && round >= MAX_TOOL_ROUNDS ? { tool_choice: "none" } : {}),
            ...format(input),
          }),
        });
        if (response.status === 429) throw new AccessError(429, "O serviço de IA atingiu o limite. Aguarde e tente novamente.");
        if (!response.ok) throw new Error("provider");
        const { output } = outputSchema.parse(await response.json());
        const calls = output.filter((item) => item.type === "function_call");
        if (calls.length && round < MAX_TOOL_ROUNDS) {
          // Sem armazenamento na OpenAI, a saída inteira volta na ordem original.
          items.push(...output);
          for (const call of calls) items.push({ type: "function_call_output", call_id: call.call_id, output: JSON.stringify(await runTool(tools, call.name, call.arguments)) });
          continue;
        }
        const text = output.filter((item) => item.type === "message").flatMap((item) => item.content ?? []).filter((item) => item.type === "output_text").map((item) => item.text ?? "").join("\n").trim();
        if (!text || text.length > 20_000) throw new Error("output");
        const correction = corrected ? undefined : input.review?.(text);
        if (!correction) return text;
        corrected = true;
        items.push(...output, { role: "user", content: correction });
      }
    } catch (error) {
      if (error instanceof AccessError) throw error;
      // Nunca propagar erros HTTP, respostas ou headers que possam conter dados/segredos.
      throw new AccessError(503, "Não foi possível obter uma resposta da IA. A conversa foi preservada; tente novamente.");
    }
  } };
}
