// Minimal client for any OpenAI-compatible chat completions endpoint with tool calling.

export interface ToolCall { id: string; type: "function"; function: { name: string; arguments: string } }
export type Message =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ChatResult {
  content: string | null;
  reasoning?: string | null;
  tool_calls: ToolCall[];
  model: string;
  usage: { prompt_tokens: number; completion_tokens: number };
}

export interface LLMConfig { baseUrl: string; apiKey: string; model: string; timeoutMs?: number }

export function configFromEnv(): LLMConfig {
  const baseUrl = process.env.LLM_BASE_URL;
  const apiKey = process.env.LLM_API_KEY;
  if (!baseUrl || !apiKey) throw new Error("Set LLM_BASE_URL and LLM_API_KEY (any OpenAI-compatible endpoint). See README.");
  return { baseUrl: baseUrl.replace(/\/$/, ""), apiKey, model: process.env.LLM_MODEL ?? "claude-sonnet-4-6" };
}

// Some gateways answer with server-sent events even when stream=false. Accept both shapes.
function parse(raw: string): ChatResult {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    const j = JSON.parse(trimmed);
    const m = j.choices?.[0]?.message ?? {};
    return {
      content: m.content ?? null,
      reasoning: m.reasoning_content ?? m.reasoning ?? null,
      tool_calls: m.tool_calls ?? [],
      model: j.model ?? "",
      usage: { prompt_tokens: j.usage?.prompt_tokens ?? 0, completion_tokens: j.usage?.completion_tokens ?? 0 },
    };
  }
  let content = "";
  let reasoning = "";
  let model = "";
  const calls = new Map<number, ToolCall>();
  const usage = { prompt_tokens: 0, completion_tokens: 0 };
  for (const line of trimmed.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    const j = JSON.parse(data);
    model ||= j.model ?? "";
    if (j.usage) Object.assign(usage, { prompt_tokens: j.usage.prompt_tokens ?? 0, completion_tokens: j.usage.completion_tokens ?? 0 });
    const d = j.choices?.[0]?.delta ?? j.choices?.[0]?.message ?? {};
    if (d.content) content += d.content;
    if (d.reasoning_content) reasoning += d.reasoning_content;
    for (const tc of d.tool_calls ?? []) {
      const idx = tc.index ?? calls.size;
      const cur = calls.get(idx) ?? { id: tc.id ?? `call_${idx}`, type: "function" as const, function: { name: "", arguments: "" } };
      if (tc.id) cur.id = tc.id;
      if (tc.function?.name) cur.function.name += tc.function.name;
      if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
      calls.set(idx, cur);
    }
  }
  return { content: content || null, reasoning: reasoning || null, tool_calls: [...calls.values()], model, usage };
}

export async function chat(cfg: LLMConfig, messages: Message[], tools: unknown[]): Promise<ChatResult> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
        // Streaming keeps long generations (the final case file) from hitting gateway timeouts.
        body: JSON.stringify({ model: cfg.model, messages, tools, stream: true, stream_options: { include_usage: true }, temperature: 0.2, max_tokens: 16000 }),
        signal: AbortSignal.timeout(cfg.timeoutMs ?? 300_000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
      return parse(text);
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export const _parseForTests = parse;
