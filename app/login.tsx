"use client";

import { Eye, EyeOff, LoaderCircle, Lock, MapPin, User } from "lucide-react";
import { useState, type FormEvent } from "react";

export default function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", username, password }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Giriş yapılamadı.");
      onSuccess();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Giriş yapılamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={(e) => void submit(e)}>
        <span className="login-logo"><MapPin size={26} /></span>
        <h1>İşletme Arama</h1>
        <p>Personel Paneli Girişi</p>
        <label className="login-field">
          <span>Kullanıcı adı</span>
          <span className="field-control"><User size={17} className="field-icon" />
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required placeholder="Örn. buraktosun" />
          </span>
        </label>
        <label className="login-field">
          <span>Şifre</span>
          <span className="field-control"><Lock size={17} className="field-icon" />
            <input type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required placeholder="Şifreniz" />
            <button type="button" className="icon-button login-eye" aria-label={show ? "Şifreyi gizle" : "Şifreyi göster"} onClick={() => setShow(!show)}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
          </span>
        </label>
        {error && <p className="search-error" role="alert">{error}</p>}
        <button type="submit" className="primary-button login-submit" disabled={busy}>
          {busy ? <LoaderCircle size={18} className="spin" /> : <Lock size={18} />} Giriş Yap
        </button>
      </form>
    </div>
  );
}
