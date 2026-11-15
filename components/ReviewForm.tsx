"use client";

import { useState } from "react";

export default function ReviewForm({ orderItemId, teaName, authorName }: { orderItemId: string; teaName: string; authorName: string }) {
  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [name, setName] = useState(authorName);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/reviews", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderItemId, rating, text, authorName: name, publicationConsent: consent }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Не удалось отправить отзыв.");
      setSent(true);
      setMessage("Спасибо! Отзыв отправлен на модерацию.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось отправить отзыв.");
    } finally { setBusy(false); }
  }

  if (sent) return <p className="review-form-message" role="status">{message}</p>;
  return (
    <form className="review-form" onSubmit={submit}>
      <strong>Оставить отзыв: {teaName}</strong>
      <label>Оценка
        <select value={rating} onChange={(event) => setRating(Number(event.target.value))}>
          {[5,4,3,2,1].map((value) => <option key={value} value={value}>{"★".repeat(value)} ({value}/5)</option>)}
        </select>
      </label>
      <label>Как к вам обращаться
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
      </label>
      <label>Ваш отзыв
        <textarea value={text} onChange={(event) => setText(event.target.value)} minLength={10} maxLength={2000} rows={4} required />
      </label>
      <label className="review-consent">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required />
        Я согласен(на) на публикацию указанного имени и текста отзыва на сайте.
      </label>
      {message && <p className="review-form-message" role="alert">{message}</p>}
      <button type="submit" disabled={busy || !consent}>{busy ? "Отправляем…" : "Отправить отзыв"}</button>
    </form>
  );
}
