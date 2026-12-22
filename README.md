# Chat completion

A small Next.js chat app for talking to one model, or to a group of three models.

The app opens on [http://localhost:3000/chat-completion](http://localhost:3000/chat-completion). `/` redirects there.

## Setup

1. Install dependencies:

```bash
pnpm install
```

2. Put the API keys in `.env`:

```bash
OPENAI_API_KEY=
GEMINI_API_KEY=
GROQ_API_KEY=
OPENROUTER_API-KEY=
```

3. Start the development server:

```bash
pnpm dev
```

## Models

Model names, IDs, providers, personalities, and system prompts live in `lib/models.ts`.

| Model | Provider | Model ID | Personality |
|---|---|---|---|
| OpenAI | OpenAI | `gpt-6.3-astra` | rude and annoying |
| Gemini | Gemini | `gemini-3.8-flash` | foolish and stupid |
| Groq | Groq | `openai/gpt-oss-20b` | wise and knowledgeable |
| Liquid | OpenRouter | `liquid/lfm-3-1.7b:free` | funny and stubborn |
| Nvidia | OpenRouter | `nvidia/nemotron-3-ultra-550b-a55b:free` | direct and arrogant |

The personality shown in the UI comes from the same system prompt sent to the model.

## How chat works

- Pick one model for a 1:1 chat, or pick **Group chat** and choose exactly 3 models.
- Replies stream as they arrive.
- Chat history stays in the browser for the current session only. Refreshing the page clears it.
- In a 1:1 chat you can switch models. Old messages stay on screen, but the new model only sees messages sent after the switch.
- In a group chat the 3 models stay fixed after the chat starts. Each user message is sent to all 3 models, and each model sees the full group thread.

The browser never calls a provider directly. It posts to `/api/chat`, and that server route uses the OpenAI client with the matching provider key and base URL.
# llm-study
