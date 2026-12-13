import Link from "next/link";

const modes = [
  { href: "/ask", title: "Ask", text: "Rules, schedules and categories, with the rulebook section cited." },
  { href: "/coach", title: "Coach", text: "Paste your own argument and get questions and feedback." },
  { href: "/evidence", title: "Evidence", text: "Find real sources with exact quotes and citations." },
];

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-3xl font-semibold">Maxwell</h1>
      <p className="mt-2 text-muted-foreground">
        Your coach for NHI Great Debaters. Maxwell is an AI and never writes your work for you.
      </p>
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {modes.map((m) => (
          <Link key={m.href} href={m.href} className="rounded-lg border p-4 hover:bg-muted">
            <h2 className="font-medium">{m.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{m.text}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
