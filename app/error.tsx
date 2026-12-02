"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl rounded-2xl bg-white p-6 shadow-card">
      <h1 className="text-3xl">That Was Refused</h1>
      <p className="mt-2">{error.message || "The app refused this action."}</p>
      <p className="mt-1 text-sm text-muted">The rules are enforced on the server, so a hidden button can&rsquo;t get around them.</p>
      <button onClick={reset} className="mt-4 rounded-full bg-coffee px-5 py-2 text-sm font-semibold text-cream">
        Go back
      </button>
    </main>
  );
}
