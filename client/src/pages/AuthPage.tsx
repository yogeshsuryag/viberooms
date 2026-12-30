import React, { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { THEMES, useTheme } from "../lib/theme";

export function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const { login, signup, user } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.body.dataset.nav = "auth";
  }, []);

  useEffect(() => {
    if (user) navigate("/", { replace: true });
  }, [user, navigate]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        await login(identifier, password);
      } else {
        await signup({ username, email, password, displayName: displayName || username });
      }
      navigate("/", { replace: true });
    } catch (err: any) {
      setError(err.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const loginDemo = async () => {
    setError(null);
    setBusy(true);
    try {
      await login("mira@viberooms.dev", "viberooms1234");
      navigate("/", { replace: true });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="logo" style={{ justifyContent: "space-between" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <i />
            Viberooms
          </span>
          <div className="qtheme-dots">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.name}
                className={"qtheme-dot" + (theme === t.id ? " on" : "")}
                style={{ background: t.swatch }}
                onClick={() => setTheme(t.id, false)}
              />
            ))}
          </div>
        </div>

        <h1>{mode === "login" ? "Welcome back" : "Claim your desk"}</h1>
        <p className="modal-sub">
          {mode === "login"
            ? "Sign in to join study rooms, streams, and watch parties."
            : "Create a Viberooms account for quiet coworking, streams & opt-in sharing."}
        </p>

        {error && <div className="auth-err">{error}</div>}

        <form onSubmit={onSubmit}>
          {mode === "login" ? (
            <div className="field">
              <label htmlFor="identifier">Email or username</label>
              <input
                id="identifier"
                name="identifier"
                required
                placeholder="mira@viberooms.dev or mira"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </div>
          ) : (
            <>
              <div className="field">
                <label htmlFor="displayName">Display name</label>
                <input
                  id="displayName"
                  name="displayName"
                  required
                  placeholder="Surya G."
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="username">Username</label>
                <input
                  id="username"
                  name="username"
                  required
                  placeholder="surya"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={6}
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button className="btn primary" type="submit" disabled={busy} style={{ width: "100%", justifyContent: "center", height: 40 }}>
            {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
          </button>
        </form>

        <div style={{ marginTop: 14, fontSize: 13, color: "var(--ink-3)", textAlign: "center" }}>
          {mode === "login" ? (
            <>
              New here?{" "}
              <Link to="/signup" style={{ color: "var(--accent)", textDecoration: "none", fontWeight: 500 }}>
                Sign up
              </Link>
            </>
          ) : (
            <>
              Already have a desk?{" "}
              <Link to="/login" style={{ color: "var(--accent)", textDecoration: "none", fontWeight: 500 }}>
                Log in
              </Link>
            </>
          )}
        </div>

        <div className="auth-demo">
          <span>Demo: mira@viberooms.dev / viberooms1234</span>
          <button type="button" className="btn" onClick={loginDemo} disabled={busy} style={{ height: 30, padding: "0 10px", fontSize: 12 }}>
            Demo login
          </button>
        </div>
      </div>
    </div>
  );
}
