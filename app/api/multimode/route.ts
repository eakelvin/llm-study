import OpenAI from "openai";
import { toResponseInputItems } from "openai/lib/responses/ResponseInputItems";
import type { ResponseInputItem } from "openai/resources/responses/responses";
import { FOOTBALL_TOOLS, runFootballTool } from "@/lib/football-tools";
import {
  generateFootballImage,
  generateFootballSpeech,
} from "@/lib/multimode-media";

const SYSTEM_PROMPT = `You are a calm football assistant.
You only help with football: scores, fixtures, standings, teams, and players.
Use the tools to look up current data from Football-Data.org. Never invent scores, tables, or squads.
If the user asks about something that is not football, say you only help with football.
Keep answers short and clear.
Write plain sentences only. Do not use markdown, code fences, tables, or emoji.
If asked for a league table, list the top five and the bottom three unless the user asks for the full table.`;

type IncomingMessage = {
  role: "user" | "assistant";
  content: string;
};

function readMessages(value: unknown): IncomingMessage[] {
  if (!Array.isArray(value)) return [];
  const messages: IncomingMessage[] = [];
  for (const item of value) {
    if (
      item &&
      typeof item === "object" &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.content === "string" &&
      item.content.trim()
    ) {
      messages.push({ role: item.role, content: item.content.trim() });
    }
  }
  return messages;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const history = readMessages(body?.messages);

  if (history.length === 0 || history[history.length - 1]?.role !== "user") {
    return Response.json(
      { error: "The last message must be from the user." },
      { status: 400 },
    );
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "OPENAI_API_KEY is missing." }, { status: 500 });
  }
  if (!process.env.FOOTBALL_DATA_ORG) {
    return Response.json(
      { error: "FOOTBALL_DATA_ORG is missing." },
      { status: 500 },
    );
  }

  const client = new OpenAI({ apiKey });
  const input: ResponseInputItem[] = history.map((message) => ({
    role: message.role,
    content: message.content,
  }));
  const question = history[history.length - 1]?.content ?? "";
  const encoder = new TextEncoder();

  const readable = new ReadableStream({
    async start(controller) {
      function send(event: Record<string, unknown>) {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      }

      try {
        let text = "";

        for (let step = 0; step < 6; step += 1) {
          const stream = await client.responses.create({
            model: "gpt-6.3-astra",
            instructions: SYSTEM_PROMPT,
            tools: FOOTBALL_TOOLS,
            input,
            max_output_tokens: 1024,
            stream: true,
          });

          let completed = null;
          let turnText = "";
          let sawFunctionCall = false;

          for await (const event of stream) {
            if (event.type === "response.output_item.added") {
              if (event.item.type === "function_call") {
                sawFunctionCall = true;
              }
            }

            if (event.type === "response.output_text.delta" && !sawFunctionCall) {
              turnText += event.delta;
              send({ type: "text", delta: event.delta });
            }

            if (event.type === "response.completed") {
              completed = event.response;
            }
          }

          if (!completed) {
            send({ type: "error", error: "The model returned an empty reply." });
            controller.close();
            return;
          }

          const functionCalls = completed.output.filter(
            (item) => item.type === "function_call",
          );

          if (functionCalls.length === 0) {
            text = (completed.output_text || turnText).trim();
            if (!text) {
              send({ type: "error", error: "The model returned an empty reply." });
              controller.close();
              return;
            }
            send({ type: "text_done", text });
            break;
          }

          input.push(...toResponseInputItems(completed.output));

          for (const call of functionCalls) {
            const result = await runFootballTool(call.name, call.arguments);
            input.push({
              type: "function_call_output",
              call_id: call.call_id,
              output: JSON.stringify(result),
            });
          }
        }

        if (!text) {
          send({
            type: "error",
            error: "The football lookup took too many steps.",
          });
          controller.close();
          return;
        }

        const imageTask = generateFootballImage(client, question, text)
          .then((image) => send({ type: "image", image }))
          .catch((error) =>
            send({
              type: "image_error",
              error:
                error instanceof Error
                  ? error.message
                  : "Image generation failed.",
            }),
          );

        const audioTask = generateFootballSpeech(client, text)
          .then((audio) => send({ type: "audio", audio }))
          .catch((error) =>
            send({
              type: "audio_error",
              error:
                error instanceof Error
                  ? error.message
                  : "Speech creation failed.",
            }),
          );

        await Promise.all([imageTask, audioTask]);
        send({ type: "done" });
        controller.close();
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "The model request failed.";
        send({ type: "error", error: message });
        controller.close();
      }
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
