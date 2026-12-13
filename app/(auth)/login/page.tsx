"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

export default function Login() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await createClient().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${location.origin}/auth/callback` },
    });
    setMsg(error ? error.message : "Check your email for the sign-in link.");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Maxwell</h1>
      <p className="text-sm text-muted-foreground">
        Maxwell is an AI. Staff can review conversations for safety.
      </p>
      <form onSubmit={send} className="flex flex-col gap-3">
        <input
          type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="Email" className="rounded-md border px-3 py-2"
        />
        <Button type="submit">Send sign-in link</Button>
      </form>
      {msg && <p className="text-sm">{msg}</p>}
    </main>
  );
}
