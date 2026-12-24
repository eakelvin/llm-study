"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

type Message = {
    id: string;
    mine?: boolean;
    text: string;
    image?: string;
    audio?: string;
    imageLabel?: string;
    imageHint?: string;
    ready?: boolean;
};

const STARTERS = [
    "What was the last Arsenal score?",
    "Show me the Premier League table",
    "Who is Kylian Mbappé?",
];

function ReplyImage({
    image,
    label,
    hint,
}: {
    image?: string;
    label: string;
    hint: string;
}) {
    if (image) {
        return (
            <img
                src={image}
                alt={label}
                className="mt-3 h-40 w-full rounded-2xl border border-[var(--line)] object-cover"
            />
        );
    }

    return (
        <div className="mt-3 overflow-hidden rounded-2xl border border-[var(--line)] bg-[#e8efe4]">
            <div className="relative flex h-40 items-end bg-[linear-gradient(180deg,#c9dcc4_0%,#7fa37a_55%,#4f7a52_100%)] px-4 py-3">
                <div className="absolute inset-x-8 top-8 h-16 rounded-full border border-white/40" />
                <div className="absolute left-1/2 top-6 h-20 w-px -translate-x-1/2 bg-white/40" />
                <div>
                    <p className="text-xs text-white/80">{hint}</p>
                    <p className="text-lg font-medium text-white">{label}</p>
                </div>
            </div>
        </div>
    );
}

export function MultimodePrototype() {
    const [draft, setDraft] = useState("");
    const [messages, setMessages] = useState<Message[]>([]);
    const [busy, setBusy] = useState(false);
    const [playingId, setPlayingId] = useState<string | null>(null);
    const threadRef = useRef<HTMLDivElement>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);

    useEffect(() => {
        threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
    }, [messages, busy]);

    useEffect(() => {
        return () => {
            audioRef.current?.pause();
            window.speechSynthesis?.cancel();
        };
    }, []);

    function stopPlayback() {
        audioRef.current?.pause();
        audioRef.current = null;
        window.speechSynthesis?.cancel();
        setPlayingId(null);
    }

    function playReply(message: Message) {
        if (playingId === message.id) {
            stopPlayback();
            return;
        }

        stopPlayback();

        if (message.audio) {
            const audio = new Audio(message.audio);
            audioRef.current = audio;
            audio.onended = () => setPlayingId(null);
            audio.onerror = () => setPlayingId(null);
            setPlayingId(message.id);
            void audio.play();
            return;
        }

        if (!window.speechSynthesis) return;
        const utterance = new SpeechSynthesisUtterance(message.text);
        utterance.rate = 1;
        utterance.onend = () => setPlayingId(null);
        utterance.onerror = () => setPlayingId(null);
        setPlayingId(message.id);
        window.speechSynthesis.speak(utterance);
    }

    async function send(text: string) {
        const question = text.trim();
        if (!question || busy) return;

        const userMessage: Message = {
            id: `user-${Date.now()}`,
            mine: true,
            text: question,
        };

        const history = [...messages, userMessage]
            .filter((message) => message.text.trim())
            .map((message) => ({
                role: message.mine ? ("user" as const) : ("assistant" as const),
                content: message.text,
            }));

        setMessages((current) => [...current, userMessage]);
        setDraft("");
        setBusy(true);

        try {
            const response = await fetch("/api/multimode", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ messages: history }),
            });

            if (!response.ok) {
                const payload = await response.json().catch(() => null);
                throw new Error(payload?.error || "The football lookup failed.");
            }

            if (!response.body) {
                throw new Error("The football lookup failed.");
            }

            const replyId = `reply-${Date.now()}`;
            let replyStarted = false;
            let replyText = "";

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = "";

            function upsertReply(update: Partial<Message>) {
                const starting = !replyStarted;
                replyStarted = true;
                setMessages((current) => {
                    if (starting) {
                        return [
                            ...current,
                            {
                                id: replyId,
                                text: "",
                                imageLabel: question,
                                imageHint: "Making the image…",
                                ...update,
                            },
                        ];
                    }

                    return current.map((message) =>
                        message.id === replyId ? { ...message, ...update } : message,
                    );
                });
            }

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split("\n");
                buffer = lines.pop() ?? "";

                for (const line of lines) {
                    if (!line.trim()) continue;
                    const event = JSON.parse(line) as {
                        type?: string;
                        delta?: string;
                        text?: string;
                        image?: string;
                        audio?: string;
                        error?: string;
                    };

                    if (event.type === "text" && event.delta) {
                        replyText += event.delta;
                        upsertReply({ text: replyText });
                    }

                    if (event.type === "text_done" && event.text) {
                        replyText = event.text;
                        upsertReply({ text: replyText });
                    }

                    if (event.type === "image" && event.image) {
                        upsertReply({ image: event.image, imageHint: "Football" });
                    }

                    if (event.type === "audio" && event.audio) {
                        upsertReply({ audio: event.audio });
                    }

                    if (event.type === "image_error") {
                        upsertReply({ imageHint: "Image unavailable" });
                    }

                    if (event.type === "done") {
                        upsertReply({ ready: true });
                    }

                    if (event.type === "error") {
                        throw new Error(event.error || "The football lookup failed.");
                    }
                }
            }

            if (!replyText.trim()) {
                throw new Error("The model returned an empty reply.");
            }

            upsertReply({ ready: true });
        } catch (error) {
            const message =
                error instanceof Error ? error.message : "The football lookup failed.";
            setMessages((current) => {
                const last = current[current.length - 1];
                if (last && !last.mine) {
                    return current.map((item) =>
                        item.id === last.id
                            ? {
                                  ...item,
                                  text: message,
                                  imageHint: "Lookup failed",
                              }
                            : item,
                    );
                }
                return [
                    ...current,
                    {
                        id: `reply-${Date.now()}`,
                        text: message,
                        imageLabel: "Football",
                        imageHint: "Lookup failed",
                    },
                ];
            });
        } finally {
            setBusy(false);
        }
    }

    function onSubmit(event: FormEvent) {
        event.preventDefault();
        send(draft);
    }

    return (
        <div className="mx-auto flex h-dvh w-full max-w-md flex-col px-5 py-6">
            <header className="shrink-0 pb-4">
                <p className="text-sm text-[var(--muted)]">Football Assistant</p>
                <h1 className="mt-1 text-2xl font-medium tracking-tight">Your favorite football guide</h1>
            </header>

            <div
                ref={threadRef}
                className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-4"
            >
                {messages.length === 0 && !busy && (
                    <div className="flex flex-1 flex-col justify-end">
                        <p className="text-[15px] leading-6 text-[var(--muted)]">
                            Scores, fixtures, standings, teams, and players. Each reply comes
                            with text, sound, and an image.
                        </p>
                        <div className="mt-5 flex flex-col gap-2">
                            {STARTERS.map((starter) => (
                                <button
                                    key={starter}
                                    type="button"
                                    onClick={() => send(starter)}
                                    className="min-h-12 rounded-2xl border border-[var(--line)] bg-[var(--card)] px-4 text-left text-[15px]"
                                >
                                    {starter}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {messages.map((message) => (
                    <div
                        key={message.id}
                        className={`max-w-[92%] rounded-2xl px-4 py-3 text-[15px] leading-6 ${message.mine
                                ? "ml-auto bg-[var(--accent)] text-[#f7f3ec]"
                                : "border border-[var(--line)] bg-[var(--card)]"
                            }`}
                    >
                        <p className="whitespace-pre-wrap">{message.text || "…"}</p>
                        {!message.mine && message.imageLabel && message.imageHint && (
                            <>
                                {message.image || message.imageHint !== "Making the image…" ? (
                                    <ReplyImage
                                        image={message.image}
                                        label={message.imageLabel}
                                        hint={message.imageHint}
                                    />
                                ) : (
                                    <p className="mt-3 text-sm text-[var(--muted)]">
                                        Making the image…
                                    </p>
                                )}
                                {(message.audio || message.ready) && (
                                    <button
                                        type="button"
                                        onClick={() => playReply(message)}
                                        className="mt-3 min-h-11 rounded-2xl border border-[var(--line)] px-4 text-sm"
                                    >
                                        {playingId === message.id ? "Stop" : "Play reply"}
                                    </button>
                                )}
                                {message.audio && (
                                    <p className="mt-2 text-xs text-[var(--muted)]">
                                        AI-generated voice
                                    </p>
                                )}
                            </>
                        )}
                    </div>
                ))}

                {busy && messages[messages.length - 1]?.mine && (
                    <div className="max-w-[92%] rounded-2xl border border-[var(--line)] bg-[var(--card)] px-4 py-3 text-[15px] text-[var(--muted)]">
                        Looking that up…
                    </div>
                )}
            </div>

            <form onSubmit={onSubmit} className="flex shrink-0 gap-2 pt-2">
                <input
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Ask about football"
                    disabled={busy}
                    className="min-h-12 flex-1 rounded-2xl border border-[var(--line)] bg-[var(--card)] px-4 text-[16px] outline-none disabled:opacity-60"
                />
                <button
                    type="submit"
                    disabled={busy || !draft.trim()}
                    className="min-h-12 rounded-2xl bg-[var(--accent)] px-4 text-[#f7f3ec] disabled:opacity-40"
                >
                    Send
                </button>
            </form>
        </div>
    );
}
