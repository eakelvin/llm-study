import OpenAI from "openai";
import { getModel, type Provider } from "@/lib/models";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

const PROVIDERS: Record<
  Provider,
  { baseURL: string; envNames: string[] }
> = {
  openrouter: {
    baseURL: "https://openrouter.ai/api/v1",
    envNames: ["OPENROUTER_API-KEY"],
  },
  openai: {
    baseURL: "https://api.openai.com/v1",
    envNames: ["OPENAI_API_KEY"],
  },
  gemini: {
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
    envNames: ["GEMINI_API_KEY"],
  },
  groq: {
    baseURL: "https://api.groq.com/openai/v1",
    envNames: ["GROQ_API_KEY"],
  },
};

function getApiKey(envNames: string[]) {
  for (const name of envNames) {
    const value = process.env[name];
    if (value) return { name, value };
  }
  return { name: envNames[0], value: "" };
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const modelId = body?.modelId;
  const messages = body?.messages;

  if (typeof modelId !== "string" || !getModel(modelId)) {
    return Response.json({ error: "Unknown model." }, { status: 400 });
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    return Response.json({ error: "Messages are required." }, { status: 400 });
  }

  const cleaned: ChatMessage[] = [];
  for (const message of messages) {
    if (
      (message?.role === "user" || message?.role === "assistant") &&
      typeof message?.content === "string" &&
      message.content.trim()
    ) {
      cleaned.push({
        role: message.role,
        content: message.content,
      });
    }
  }

  if (cleaned.length === 0 || cleaned[cleaned.length - 1]?.role !== "user") {
    return Response.json(
      { error: "The last message must be from the user." },
      { status: 400 },
    );
  }

  const model = getModel(modelId)!;
  const provider = PROVIDERS[model.provider];
  const apiKey = getApiKey(provider.envNames);
  if (!apiKey.value) {
    return Response.json(
      { error: `${apiKey.name} is missing.` },
      { status: 500 },
    );
  }

  const client = new OpenAI({
    baseURL: provider.baseURL,
    apiKey: apiKey.value,
  });

  try {
    const stream = await client.chat.completions.create({
      model: model.modelId,
      stream: true,
      ...(model.provider === "openai"
        ? { max_completion_tokens: 1024 }
        : { max_tokens: 1024 }),
      messages: [
        { role: "system", content: model.systemPrompt },
        ...cleaned,
      ],
      ...(model.provider === "openrouter"
        ? ({ reasoning: { exclude: true } } as Record<string, unknown>)
        : {}),
    });

    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        try {
          let sent = false;
          for await (const chunk of stream) {
            const text = chunk.choices[0]?.delta?.content;
            if (text) {
              sent = true;
              controller.enqueue(encoder.encode(text));
            }
          }
          if (!sent) {
            controller.enqueue(
              encoder.encode("The model returned an empty reply."),
            );
          }
          controller.close();
        } catch (error) {
          controller.error(error);
        }
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The model request failed.";
    return Response.json({ error: message }, { status: 502 });
  }
}
