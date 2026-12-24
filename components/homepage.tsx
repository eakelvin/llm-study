import Link from "next/link";

export const Homepage = () => {
    return (
        <div className="mx-auto flex h-dvh w-full max-w-md flex-col px-5 py-6">
            <main className="flex flex-1 flex-col">
                <p className="text-sm text-[var(--muted)]">Home</p>
                <h1 className="mt-2 text-3xl font-medium tracking-tight">
                    Choose an app
                </h1>
                <p className="mt-3 text-[15px] leading-6 text-[var(--muted)]">
                    Open chat completion, or the assistant with tools, images, and audio.
                </p>

                <div className="mt-8 flex flex-col gap-2">
                    <Link
                        href="/chat-completion"
                        className="flex min-h-14 items-center justify-between rounded-2xl border border-[var(--line)] bg-[var(--card)] px-4 text-[17px]"
                    >
                        <span>Chat completion</span>
                        <span className="text-sm text-[var(--muted)]">Open</span>
                    </Link>
                    <Link
                        href="/multimode"
                        className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-[var(--accent)] px-4 py-3 text-[17px] text-[#f7f3ec]"
                    >
                        <span>Tool calling, image generation, and audio</span>
                        <span className="shrink-0 text-sm text-[#d8d1c6]">Open</span>
                    </Link>
                </div>
            </main>
        </div>
    );
};
