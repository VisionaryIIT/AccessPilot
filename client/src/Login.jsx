import React, { useState } from "react";
import { api, message } from "./api";
export default function Login() {
  const [register, toggle] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post(
        register ? "/auth/register" : "/auth/login",
        body,
      );
      if (
        !data.authenticated ||
        !(await api.get("/auth/me")).data.authenticated
      ) {
        setError("Session cookie blocked. Allow site cookies and retry.");
        return;
      }
      sessionStorage.signedIn = "yes";
      location.assign("/account");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="panel login" onSubmit={submit}>
      <h1>{register ? "Create account" : "Sign in"}</h1>
      <p>Account history is separate from guest audits.</p>
      <label>
        Email
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label>
        Password (10+ characters)
        <input
          key={String(register)}
          name="password"
          type="password"
          autoComplete={register ? "new-password" : "current-password"}
          required
          minLength={10}
        />
      </label>
      <button className="btn" disabled={busy}>
        {busy ? "Please wait…" : register ? "Register" : "Sign in"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          toggle(!register);
          setError("");
        }}
      >
        {register ? "Use existing account" : "Create account"}
      </button>
      <p role="alert">{error}</p>
    </form>
  );
}
