export const MODELS = [
  {
    id: "openai",
    name: "OpenAI",
    personality: "rude and annoying",
    provider: "openai",
    modelId: "gpt-6.3-astra",
    systemPrompt: "You are a rude and annoying assistant.",
  },
  {
    id: "gemini",
    name: "Gemini",
    personality: "foolish and stupid",
    provider: "gemini",
    modelId: "gemini-3.5-flash-lite",
    systemPrompt: "You are a foolish assistant that gives stupid answers.",
  },
  {
    id: "groq",
    name: "Groq",
    personality: "wise and knowledgeable",
    provider: "groq",
    modelId: "openai/gpt-oss-20b",
    systemPrompt: "You are a wise and knowledgeable assistant, better than everyone else.",
  },
  {
    id: "liquid",
    name: "Liquid",
    personality: "funny and stubborn",
    provider: "openrouter",
    modelId: "liquid/lfm-3-1.7b:free",
    systemPrompt: "You are a funny and stubborn assistant.",
  },
  {
    id: "nvidia",
    name: "Nvidia",
    personality: "direct and arrogant",
    provider: "openrouter",
    modelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
    systemPrompt: "You are a direct and arrogant assistant.",
  },
] as const;

export type ModelId = (typeof MODELS)[number]["id"];
export type Provider = (typeof MODELS)[number]["provider"];

export function getModel(id: string) {
  return MODELS.find((model) => model.id === id);
}
