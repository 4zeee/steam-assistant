import React, { useState } from "react";
import Icon from "./Icon.jsx";
import { submitFeedback } from "../api.js";

const CATEGORIES = [
  { id: "idea", label: "Feature idea" },
  { id: "bug", label: "Bug report" },
  { id: "praise", label: "Praise" },
  { id: "other", label: "Something else" },
];

export default function FeedbackForm() {
  const [category, setCategory] = useState("idea");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    if (!message.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await submitFeedback({ category, message: message.trim(), email: email.trim() || null });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="feedback-done">
        <div className="feedback-check"><Icon name="check" size={22} /></div>
        <p><strong>Thanks for the feedback!</strong></p>
        <p className="muted">It's been logged. We read everything.</p>
      </div>
    );
  }

  return (
    <form className="feedback-form" onSubmit={submit}>
      <label className="field-label">What's this about?</label>
      <div className="feedback-cats">
        {CATEGORIES.map((c) => (
          <button
            type="button"
            key={c.id}
            className={`feedback-cat ${category === c.id ? "active" : ""}`}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <label className="field-label">Your feedback</label>
      <textarea
        className="feedback-text"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="Tell us what you think, what's missing, or what broke…"
        rows={7}
        maxLength={5000}
      />
      <div className="feedback-count">{message.length}/5000</div>

      <label className="field-label">Email <span className="muted">(optional — if you'd like a reply)</span></label>
      <input
        type="email"
        className="feedback-email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@example.com"
      />

      {error && <div className="feedback-error">{error}</div>}

      <div className="feedback-actions">
        <button type="submit" disabled={busy || !message.trim()}>
          <Icon name="send" size={14} /> {busy ? "Sending…" : "Send feedback"}
        </button>
      </div>
    </form>
  );
}
