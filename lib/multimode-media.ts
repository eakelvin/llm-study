import type OpenAI from "openai";

export async function generateFootballImage(
  client: OpenAI,
  question: string,
  answer: string,
) {
  const result = await client.images.generate({
    model: "gpt-image-2.6-flare",
    prompt: [
      "A calm, minimal football illustration that matches this request and answer.",
      "Soft natural light, simple shapes, no text, no logos, no watermarks.",
      "Do not depict a real person's face.",
      `Request: ${question}`,
      `Answer: ${answer}`,
    ].join("\n"),
    size: "1024x1024",
    quality: "medium",
  });

  const image = result.data?.[0]?.b64_json;
  if (!image) {
    throw new Error("Image generation returned no image.");
  }

  return `data:image/png;base64,${image}`;
}

export async function generateFootballSpeech(client: OpenAI, text: string) {
  const speech = await client.audio.speech.create({
    model: "gpt-4o-mini-tts",
    voice: "marin",
    input: text.slice(0, 4096),
    instructions: "Speak calmly and clearly, like a quiet football guide.",
    response_format: "mp3",
  });

  const buffer = Buffer.from(await speech.arrayBuffer());
  return `data:audio/mpeg;base64,${buffer.toString("base64")}`;
}
