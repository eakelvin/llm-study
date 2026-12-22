"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { MODELS, type ModelId } from "@/lib/models";

type Screen = "start" | "group-pick" | "chat";

type ChatKind =
  | { type: "solo"; modelId: ModelId }
  | { type: "group"; modelIds: ModelId[] };

type Message = {
  id: string;
  author: string;
  text: string;
  mine?: boolean;
};

function modelName(id: ModelId) {
  return MODELS.find((model) => model.id === id)?.name ?? id;
}

function controllerAborted(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

export function ChatPrototype() {
  const [screen, setScreen] = useState<Screen>("start");
  const [selectedGroup, setSelectedGroup] = useState<ModelId[]>([]);
  const [chat, setChat] = useState<ChatKind | null>(null);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [switching, setSwitching] = useState(false);
  const [busy, setBusy] = useState(false);
  const streamId = useRef(0);
  const threadRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [contextFrom, setContextFrom] = useState(0);

  const title = useMemo(() => {
    if (!chat) return "Chat";
    if (chat.type === "solo") return modelName(chat.modelId);
    return "Group chat";
  }, [chat]);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
  }, [messages]);

  useEffect(() => {
    return () => stopStreaming();
  }, []);

  function stopStreaming() {
    streamId.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
  }

  function startSolo(modelId: ModelId) {
    stopStreaming();
    setChat({ type: "solo", modelId });
    setMessages([]);
    setContextFrom(0);
    setDraft("");
    setSwitching(false);
    setScreen("chat");
  }

  function toggleGroupModel(modelId: ModelId) {
    setSelectedGroup((current) => {
      if (current.includes(modelId)) {
        return current.filter((id) => id !== modelId);
      }
      if (current.length === 3) return current;
      return [...current, modelId];
    });
  }

  function startGroup() {
    if (selectedGroup.length !== 3) return;
    stopStreaming();
    setChat({ type: "group", modelIds: selectedGroup });
    setMessages([]);
    setDraft("");
    setScreen("chat");
  }

  function resetToStart() {
    stopStreaming();
    setScreen("start");
    setChat(null);
    setSelectedGroup([]);
    setMessages([]);
    setContextFrom(0);
    setDraft("");
    setSwitching(false);
  }

  function switchSolo(modelId: ModelId) {
    if (chat?.type !== "solo") return;
    if (chat.modelId === modelId) {
      setSwitching(false);
      return;
    }
    setChat({ type: "solo", modelId });
    setContextFrom(messages.length);
    setSwitching(false);
  }

  function toSoloMessages(history: Message[]) {
    return history
      .filter((message) => message.text.trim())
      .map((message) => ({
        role: message.mine ? ("user" as const) : ("assistant" as const),
        content: message.text,
      }));
  }

  function toGroupMessages(history: Message[], modelId: ModelId) {
    const name = modelName(modelId);
    return history
      .filter((message) => message.text.trim())
      .map((message) => {
        if (message.mine) {
          return { role: "user" as const, content: message.text };
        }
        if (message.author === name) {
          return { role: "assistant" as const, content: message.text };
        }
        return {
          role: "user" as const,
          content: `${message.author}: ${message.text}`,
        };
      });
  }

  async function streamReply(
    modelId: ModelId,
    messages: { role: "user" | "assistant"; content: string }[],
    replyId: string,
    activeStream: number,
    signal: AbortSignal,
  ) {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        modelId,
        messages,
      }),
    });

    if (!response.ok || !response.body) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.error || "The model request failed.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (streamId.current !== activeStream) return;
      const chunk = decoder.decode(value, { stream: true });
      if (!chunk) continue;
      setMessages((current) =>
        current.map((message) =>
          message.id === replyId
            ? { ...message, text: message.text + chunk }
            : message,
        ),
      );
    }
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !chat || busy) return;

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      author: "You",
      text,
      mine: true,
    };

    if (chat.type === "solo") {
      const replyId = `reply-${Date.now()}`;
      const history = [...messages.slice(contextFrom), userMessage];
      const activeStream = streamId.current + 1;
      streamId.current = activeStream;
      const controller = new AbortController();
      abortRef.current = controller;
      setBusy(true);
      setMessages((current) => [
        ...current,
        userMessage,
        { id: replyId, author: modelName(chat.modelId), text: "" },
      ]);
      setDraft("");

      try {
        await streamReply(
          chat.modelId,
          toSoloMessages(history),
          replyId,
          activeStream,
          controller.signal,
        );
      } catch (error) {
        if (controllerAborted(error) || streamId.current !== activeStream) return;
        const message =
          error instanceof Error ? error.message : "The model request failed.";
        setMessages((current) =>
          current.map((item) =>
            item.id === replyId ? { ...item, text: message } : item,
          ),
        );
      } finally {
        if (streamId.current === activeStream) setBusy(false);
      }
      return;
    }

    const history = [...messages, userMessage];
    const replies: Message[] = chat.modelIds.map((modelId, index) => ({
      id: `reply-${modelId}-${Date.now()}-${index}`,
      author: modelName(modelId),
      text: "",
    }));

    const activeStream = streamId.current + 1;
    streamId.current = activeStream;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setMessages((current) => [...current, userMessage, ...replies]);
    setDraft("");

    await Promise.all(
      chat.modelIds.map(async (modelId, index) => {
        const replyId = replies[index].id;
        try {
          await streamReply(
            modelId,
            toGroupMessages(history, modelId),
            replyId,
            activeStream,
            controller.signal,
          );
        } catch (error) {
          if (controllerAborted(error) || streamId.current !== activeStream) {
            return;
          }
          const message =
            error instanceof Error ? error.message : "The model request failed.";
          setMessages((current) =>
            current.map((item) =>
              item.id === replyId ? { ...item, text: message } : item,
            ),
          );
        }
      }),
    );

    if (streamId.current === activeStream) setBusy(false);
  }

  return (
    <div className="mx-auto flex h-dvh w-full max-w-md flex-col px-5 py-6">
      {screen === "start" && (
        <main className="flex flex-1 flex-col overflow-y-auto">
          <p className="text-sm text-[var(--muted)]">Chat completion</p>
          <h1 className="mt-2 text-3xl font-medium tracking-tight">
            Choose how to chat
          </h1>
          <p className="mt-3 text-[15px] leading-6 text-[var(--muted)]">
            Pick one model, or start a group chat with three models.
          </p>

          <div className="mt-8 flex flex-col gap-2">
            {MODELS.map((model) => (
              <button
                key={model.id}
                type="button"
                onClick={() => startSolo(model.id)}
                className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--card)] px-4 text-left text-[17px]"
              >
                <span className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span>{model.name}</span>
                  <span className="truncate text-sm text-[var(--muted)]">
                    {model.personality}
                  </span>
                </span>
                <span className="shrink-0 text-sm text-[var(--muted)]">Chat</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedGroup([]);
              setScreen("group-pick");
            }}
            className="mt-6 flex min-h-14 items-center justify-between rounded-2xl bg-[var(--accent)] px-4 text-left text-[17px] text-[#f7f3ec]"
          >
            <span>Group chat</span>
            <span className="text-sm text-[#d8d1c6]">3 models</span>
          </button>
        </main>
      )}

      {screen === "group-pick" && (
        <main className="flex flex-1 flex-col overflow-y-auto">
          <button
            type="button"
            onClick={resetToStart}
            className="self-start text-sm text-[var(--muted)]"
          >
            Back
          </button>
          <h1 className="mt-4 text-3xl font-medium tracking-tight">
            Pick 3 models
          </h1>
          <p className="mt-3 text-[15px] leading-6 text-[var(--muted)]">
            {selectedGroup.length} of 3 selected
          </p>

          <div className="mt-8 flex flex-col gap-2">
            {MODELS.map((model) => {
              const selected = selectedGroup.includes(model.id);
              const locked = !selected && selectedGroup.length === 3;
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => toggleGroupModel(model.id)}
                  disabled={locked}
                  className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl border px-4 text-left text-[17px] ${selected
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[#f7f3ec]"
                      : "border-[var(--line)] bg-[var(--card)]"
                    } ${locked ? "opacity-40" : ""}`}
                >
                  <span className="flex min-w-0 flex-1 items-baseline gap-2">
                    <span>{model.name}</span>
                    <span
                      className={`truncate text-sm ${selected ? "text-[#d8d1c6]" : "text-[var(--muted)]"
                        }`}
                    >
                      {model.personality}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm opacity-70">
                    {selected ? "Selected" : "Select"}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={startGroup}
            disabled={selectedGroup.length !== 3}
            className="mt-6 min-h-14 rounded-2xl bg-[var(--accent)] px-4 text-[17px] text-[#f7f3ec] disabled:opacity-40"
          >
            Start group chat
          </button>
        </main>
      )}

      {screen === "chat" && chat && (
        <main className="flex min-h-0 flex-1 flex-col">
          <header className="flex shrink-0 items-center justify-between gap-3 pb-4">
            <button
              type="button"
              onClick={resetToStart}
              className="text-sm text-[var(--muted)]"
            >
              Back
            </button>
            <div className="text-center">
              {chat.type === "solo" ? (
                <button
                  type="button"
                  onClick={() => setSwitching((open) => !open)}
                  disabled={busy}
                  className="text-base font-medium disabled:opacity-60"
                >
                  {title}
                </button>
              ) : (
                <h1 className="text-base font-medium">{title}</h1>
              )}
              {chat.type === "group" && (
                <p className="text-xs text-[var(--muted)]">
                  {chat.modelIds.map(modelName).join(" · ")}
                </p>
              )}
              {chat.type === "solo" && (
                <p className="text-xs text-[var(--muted)]">Switch model</p>
              )}
            </div>
            <span className="w-10" />
          </header>

          {chat.type === "solo" && switching && (
            <div className="mb-3 flex shrink-0 flex-col gap-2">
              {MODELS.map((model) => {
                const current = chat.modelId === model.id;
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => switchSolo(model.id)}
                    className={`flex min-h-12 items-center justify-between gap-3 rounded-2xl border px-4 text-left ${
                      current
                        ? "border-[var(--accent)] bg-[var(--accent)] text-[#f7f3ec]"
                        : "border-[var(--line)] bg-[var(--card)]"
                    }`}
                  >
                    <span className="flex min-w-0 flex-1 items-baseline gap-2">
                      <span>{model.name}</span>
                      <span
                        className={`truncate text-sm ${
                          current ? "text-[#d8d1c6]" : "text-[var(--muted)]"
                        }`}
                      >
                        {model.personality}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm opacity-70">
                      {current ? "Current" : "Switch"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div
            ref={threadRef}
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-4"
          >
            {messages.map((message) => (
              <div
                key={message.id}
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-6 ${message.mine
                    ? "ml-auto bg-[var(--accent)] text-[#f7f3ec]"
                    : "bg-[var(--card)] border border-[var(--line)]"
                  }`}
              >
                {!message.mine && (
                  <p className="mb-1 text-xs text-[var(--muted)]">
                    {message.author}
                  </p>
                )}
                <p>{message.text || "…"}</p>
              </div>
            ))}
          </div>

          <form onSubmit={sendMessage} className="flex shrink-0 gap-2 pt-2">
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Message"
              disabled={busy}
              className="min-h-12 flex-1 rounded-2xl border border-[var(--line)] bg-[var(--card)] px-4 text-[16px] outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-12 rounded-2xl bg-[var(--accent)] px-4 text-[#f7f3ec] disabled:opacity-40"
            >
              Send
            </button>
          </form>
        </main>
      )}
    </div>
  );
}
