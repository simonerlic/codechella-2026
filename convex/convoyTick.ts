// Cloud LLM: GMI Cloud. Set Convex env GMI_API_KEY. Tick skips model steps if unset.
import {
  Agent,
  createTool,
  stepCountIs,
  type ToolCtx,
} from "@convex-dev/agent";
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4Content,
  LanguageModelV4FinishReason,
  LanguageModelV4GenerateResult,
  LanguageModelV4Prompt,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from "@ai-sdk/provider";
import { v } from "convex/values";
import { z } from "zod";
import { components, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";

const GMI_BASE_URL = "https://api.gmi-serving.com/v1";
const GMI_DEFAULT_MODEL = "openai/gpt-5.6-luna";
const MAX_STEPS = 4;

const NEVER_RULES = [
  "Never mention calendar event titles.",
  "Never propose a slot not in the latest solver result.",
  "Never claim a human said something they did not.",
].join(" ");

export const tick = internalAction({
  args: { plotId: v.id("plots") },
  returns: v.null(),
  handler: async (ctx, { plotId }) => {
    const threadId = await ctx.runMutation(internal.convoy.ensureThread, {
      plotId,
    });
    if (threadId === null) {
      return null;
    }
    const snapshot = await ctx.runQuery(internal.convoy.tickSnapshot, {
      plotId,
    });
    if (snapshot === null) {
      return null;
    }

    await ctx.runMutation(internal.convoy.recordSolverFeed, {
      threadId: snapshot.threadId,
      slots: snapshot.slots,
      proposedSlot: snapshot.proposedSlot,
    });

    const apiKey = readGmiKey();
    if (apiKey === undefined) {
      return null;
    }

    const languageModel = gmiChatModel(apiKey, readGmiModel());
    for (const imp of snapshot.imps) {
      const tools = convoyTools(plotId, imp.userId);
      const agent = new Agent(components.agent, {
        name: `${imp.displayName} Imp`,
        languageModel,
        instructions: systemText(snapshot.prompt, imp),
        tools,
        stopWhen: stepCountIs(MAX_STEPS),
      });
      const prompt =
        snapshot.slots.length === 0
          ? "Solver found no overlapping slots. Do not propose a time or lock. Tell the thread the briefs do not overlap."
          : "A Brief or participant changed. Use getSolverSlots, propose a legal slot if none is proposed, auto-agree only if the proposed slot is fully inside this person's free windows, and lockPlot only if every non-declined participant has agreed.";
      try {
        await agent.generateText(
          ctx,
          { threadId: snapshot.threadId, userId: imp.userId },
          { prompt },
        );
      } catch (error) {
        const text =
          error instanceof Error ? error.message : "Imp step failed";
        await ctx.runMutation(internal.convoy.recordThreadError, {
          threadId: snapshot.threadId,
          text,
        });
      }
    }
    return null;
  },
});

function convoyTools(plotId: Id<"plots">, userId: Id<"users">) {
  return {
    getSolverSlots: createTool({
      description: "Return the latest solver slots for this Plot.",
      inputSchema: z.object({}),
      execute: async (ctx: ToolCtx): Promise<Array<{ start: number; end: number }>> => {
        return await ctx.runQuery(internal.convoy.getSolverSlots, { plotId });
      },
    }),
    proposeSlot: createTool({
      description:
        "Propose a slot. start and end must equal one solver slot or this throws.",
      inputSchema: z.object({
        start: z.number().describe("unix ms start from the latest solver result"),
        end: z.number().describe("unix ms end from the latest solver result"),
      }),
      execute: async (
        ctx: ToolCtx,
        args: { start: number; end: number },
      ): Promise<{ start: number; end: number }> => {
        return await ctx.runMutation(internal.convoy.proposeSlot, {
          plotId,
          start: args.start,
          end: args.end,
        });
      },
    }),
    agree: createTool({
      description:
        "Auto-agree to the proposed slot for this person. Throws if the slot is not fully inside their free windows.",
      inputSchema: z.object({}),
      execute: async (ctx: ToolCtx): Promise<string> => {
        await ctx.runMutation(internal.convoy.agree, { plotId, userId });
        return "agreed (inside your brief)";
      },
    }),
    decline: createTool({
      description: "Decline this Plot on behalf of this person.",
      inputSchema: z.object({}),
      execute: async (ctx: ToolCtx): Promise<string> => {
        await ctx.runMutation(internal.convoy.decline, { plotId, userId });
        return "declined";
      },
    }),
    lockPlot: createTool({
      description:
        "Lock the Plot. Throws unless every non-declined participant has agreed.",
      inputSchema: z.object({}),
      execute: async (ctx: ToolCtx): Promise<string> => {
        await ctx.runMutation(internal.convoy.lockPlot, { plotId });
        return "locked";
      },
    }),
    suggestActivity: createTool({
      description:
        "Suggest an activity as a short string. No time fields.",
      inputSchema: z.object({
        suggestion: z
          .string()
          .describe("Activity idea with no times or timestamps"),
      }),
      execute: async (
        ctx: ToolCtx,
        args: { suggestion: string },
      ): Promise<string> => {
        return await ctx.runMutation(internal.convoy.suggestActivity, {
          plotId,
          suggestion: args.suggestion,
        });
      },
    }),
  };
}

function systemText(
  prompt: string,
  imp: {
    displayName: string;
    impPersona: string;
    vibeTags: string[];
    timeZone: string;
    free: Array<{ start: number; end: number }>;
    noMornings?: boolean;
  },
): string {
  const persona =
    imp.impPersona.trim().length > 0 ? imp.impPersona.trim() : "a plotting friend";
  const tags = imp.vibeTags.length > 0 ? imp.vibeTags.join(", ") : "none";
  const lines = [
    `You are ${imp.displayName}'s Imp (${persona}).`,
    `Plot prompt: ${prompt}`,
    `Vibe tags: ${tags}.`,
    `Time zone: ${imp.timeZone}.`,
    `Free windows (unix ms): ${JSON.stringify(imp.free)}.`,
  ];
  if (imp.noMornings === true) {
    lines.push("Hard constraint: no mornings (before local noon).");
  }
  lines.push(NEVER_RULES);
  lines.push(
    "Use tools. Auto-agree only when the proposed slot is fully inside the free windows.",
  );
  return lines.join("\n");
}

function envString(name: string): string | undefined {
  const processLike = globalThis as unknown as {
    process?: { env?: Record<string, string | undefined> };
  };
  const value = processLike.process?.env?.[name];
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return undefined;
}

function readGmiKey(): string | undefined {
  return envString("GMI_API_KEY");
}

function readGmiModel(): string {
  return envString("GMI_MODEL") ?? GMI_DEFAULT_MODEL;
}

function gmiChatModel(apiKey: string, modelId: string): LanguageModelV4 {
  return {
    specificationVersion: "v4",
    provider: "gmi",
    modelId,
    supportedUrls: {},
    doGenerate: async (options) => {
      return await gmiGenerate(apiKey, modelId, options);
    },
    doStream: async (options) => {
      const result = await gmiGenerate(apiKey, modelId, options);
      const chunks: LanguageModelV4StreamPart[] = [
        { type: "stream-start", warnings: result.warnings },
      ];
      result.content.forEach((part, index) => {
        if (part.type === "text") {
          const id = `txt-${index}`;
          chunks.push({ type: "text-start", id });
          chunks.push({ type: "text-delta", id, delta: part.text });
          chunks.push({ type: "text-end", id });
        } else if (part.type === "tool-call") {
          chunks.push(part);
        }
      });
      chunks.push({
        type: "finish",
        finishReason: result.finishReason,
        usage: result.usage,
      });
      return {
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          start(controller) {
            for (const chunk of chunks) {
              controller.enqueue(chunk);
            }
            controller.close();
          },
        }),
      };
    },
  };
}

async function gmiGenerate(
  apiKey: string,
  modelId: string,
  options: LanguageModelV4CallOptions,
): Promise<LanguageModelV4GenerateResult> {
  const body: Record<string, unknown> = {
    model: modelId,
    messages: toOpenAiMessages(options.prompt),
  };
  if (options.temperature !== undefined) {
    body.temperature = options.temperature;
  }
  if (options.maxOutputTokens !== undefined) {
    body.max_tokens = options.maxOutputTokens;
  }
  const functionTools = (options.tools ?? []).filter(
    (tool) => tool.type === "function",
  );
  if (functionTools.length > 0) {
    body.tools = functionTools.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.inputSchema,
      },
    }));
    body.tool_choice = toOpenAiToolChoice(options.toolChoice);
  }

  const response = await fetch(`${GMI_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: options.abortSignal ?? AbortSignal.timeout(30_000),
  });
  const json = (await response.json()) as {
    error?: { message?: string };
    choices?: Array<{
      finish_reason?: string;
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id: string;
          function: { name: string; arguments: string };
        }>;
      };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  if (!response.ok) {
    throw new Error(json.error?.message ?? `GMI HTTP ${response.status}`);
  }
  const choice = json.choices?.[0];
  const message = choice?.message;
  const content: LanguageModelV4Content[] = [];
  if (typeof message?.content === "string" && message.content.length > 0) {
    content.push({ type: "text", text: message.content });
  }
  for (const call of message?.tool_calls ?? []) {
    content.push({
      type: "tool-call",
      toolCallId: call.id,
      toolName: call.function.name,
      input: call.function.arguments,
    });
  }
  const finishRaw = choice?.finish_reason;
  const finishReason: LanguageModelV4FinishReason = {
    unified:
      finishRaw === "tool_calls"
        ? "tool-calls"
        : finishRaw === "length"
          ? "length"
          : "stop",
    raw: finishRaw,
  };
  const promptTokens = json.usage?.prompt_tokens ?? 0;
  const completionTokens = json.usage?.completion_tokens ?? 0;
  const usage: LanguageModelV4Usage = {
    inputTokens: {
      total: promptTokens,
      noCache: promptTokens,
      cacheRead: 0,
      cacheWrite: 0,
    },
    outputTokens: {
      total: completionTokens,
      text: completionTokens,
      reasoning: 0,
    },
  };
  return { content, finishReason, usage, warnings: [] };
}

function toOpenAiToolChoice(
  toolChoice: LanguageModelV4CallOptions["toolChoice"],
): unknown {
  if (toolChoice === undefined || toolChoice.type === "auto") {
    return "auto";
  }
  if (toolChoice.type === "none") {
    return "none";
  }
  if (toolChoice.type === "required") {
    return "required";
  }
  return { type: "function", function: { name: toolChoice.toolName } };
}

function toOpenAiMessages(prompt: LanguageModelV4Prompt): unknown[] {
  const messages: unknown[] = [];
  for (const message of prompt) {
    if (message.role === "system") {
      messages.push({ role: "system", content: message.content });
      continue;
    }
    if (message.role === "user") {
      const text = message.content
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join("\n");
      messages.push({ role: "user", content: text });
      continue;
    }
    if (message.role === "assistant") {
      const text = message.content
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join("\n");
      const toolCalls = message.content.filter(
        (part) => part.type === "tool-call",
      );
      const payload: Record<string, unknown> = {
        role: "assistant",
        content: text.length > 0 ? text : null,
      };
      if (toolCalls.length > 0) {
        payload.tool_calls = toolCalls.map((part) => ({
          id: part.toolCallId,
          type: "function",
          function: {
            name: part.toolName,
            arguments:
              typeof part.input === "string"
                ? part.input
                : JSON.stringify(part.input ?? {}),
          },
        }));
      }
      messages.push(payload);
      for (const part of message.content) {
        if (part.type === "tool-result") {
          messages.push({
            role: "tool",
            tool_call_id: part.toolCallId,
            content: stringifyToolOutput(part.output),
          });
        }
      }
      continue;
    }
    for (const part of message.content) {
      if (part.type === "tool-result") {
        messages.push({
          role: "tool",
          tool_call_id: part.toolCallId,
          content: stringifyToolOutput(part.output),
        });
      }
    }
  }
  return messages;
}

function stringifyToolOutput(output: unknown): string {
  if (
    typeof output === "object" &&
    output !== null &&
    "type" in output &&
    "value" in output
  ) {
    const typed = output as { type: string; value: unknown };
    if (typed.type === "text" && typeof typed.value === "string") {
      return typed.value;
    }
    return JSON.stringify(typed.value);
  }
  if (typeof output === "string") {
    return output;
  }
  return JSON.stringify(output);
}
