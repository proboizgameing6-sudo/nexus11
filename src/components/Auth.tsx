"use client";
import { useState } from "react";
import { sb } from "@/lib/client";
import { ErrorNote, useTask } from "./ui";

export default function Auth({ recovering, onRecovered }: { recovering: boolean; onRecovered: () => void }) {
  const [mode, setMode] = useState<"in" | "up" | "reset">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [info, setInfo] = useState("");
  const { error, busy, run } = useTask();
  const title = recovering ? "Choose a new password" : { in: "Sign in", up: "Create account", reset: "Reset password" }[mode];

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setInfo("");
    run(async () => {
      const auth = (await sb()).auth;
      if (recovering) {
        const r = await auth.updateUser({ password }); if (r.error) throw r.error; onRecovered();
      } else if (mode === "in") {
        const r = await auth.signInWithPassword({ email, password }); if (r.error) throw r.error;
      } else if (mode === "up") {
        const r = await auth.signUp({ email, password, options: { emailRedirectTo: location.origin } }); if (r.error) throw r.error;
        if (!r.data.session) setInfo("Check your email to confirm your account.");
      } else {
        const r = await auth.resetPasswordForEmail(email, { redirectTo: location.origin }); if (r.error) throw r.error;
        setInfo("If that account exists, a reset link has been sent.");
      }
    });
  };
  return (
    <div className="center">
      <form className="panel p-6 w-full max-w-sm flex flex-col gap-3" onSubmit={submit}>
        <img src="/icons/icon-192.png" alt="" width={48} height={48} className="rounded-xl" />
        <h1 className="text-xl font-semibold tracking-widest">NEXUS 11</h1>
        <h2 className="muted">{title}</h2>
        {!recovering && <input className="input" type="email" required placeholder="Email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
        {(recovering || mode !== "reset") && <input className="input" type="password" required minLength={8} placeholder="Password (8+ characters)" autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} />}
        <ErrorNote error={error} />
        {info && <div className="note">{info}</div>}
        <button className="btn primary" disabled={busy}>{title}</button>
        {!recovering && (
          <div className="flex justify-between text-sm">
            <button type="button" className="link" onClick={() => setMode(mode === "in" ? "up" : "in")}>{mode === "in" ? "Create account" : "Back to sign in"}</button>
            {mode === "in" && <button type="button" className="link" onClick={() => setMode("reset")}>Forgot password?</button>}
          </div>
        )}
      </form>
    </div>
  );
}
