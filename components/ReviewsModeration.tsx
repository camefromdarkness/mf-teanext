"use client";

import { useCallback, useEffect, useState } from "react";

type Review = { id: string; rating: number; text: string; authorName: string; createdAt: string; tea: { name: string }; orderItem: { order: { id: string } } };

export default function ReviewsModeration() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/reviews", { cache: "no-store" });
      if (!response.ok) throw new Error("Не удалось загрузить отзывы.");
      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw new Error("Некорректный ответ сервера.");
      setReviews(data as Review[]);
    } catch (e) { setError(e instanceof Error ? e.message : "Ошибка загрузки."); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function moderate(id: string, decision: "approve" | "reject") {
    setBusyId(id); setError("");
    try {
      const response = await fetch("/api/admin/reviews/" + encodeURIComponent(id), {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось обработать отзыв.");
      setReviews((current) => current.filter((review) => review.id !== id));
    } catch (e) { setError(e instanceof Error ? e.message : "Ошибка модерации."); }
    finally { setBusyId(""); }
  }

  return <section className="admin-reviews">
    <div className="admin-reviews-heading"><h2>Отзывы на модерации</h2><button type="button" onClick={() => void load()}>Обновить</button></div>
    {error && <p role="alert" className="admin-error">{error}</p>}
    {reviews.length === 0 ? <p className="admin-reviews-empty">Новых отзывов пока нет.</p> : reviews.map((review) =>
      <article className="admin-review-card" key={review.id}>
        <div><strong>{review.tea.name}</strong><span>{review.authorName} · {"★".repeat(review.rating)} · заказ {review.orderItem.order.id.slice(-8).toUpperCase()}</span></div>
        <p>{review.text}</p>
        <small>{new Date(review.createdAt).toLocaleString("ru-RU")}</small>
        <div className="admin-review-actions">
          <button disabled={busyId === review.id} onClick={() => void moderate(review.id, "approve")}>Опубликовать</button>
          <button disabled={busyId === review.id} onClick={() => void moderate(review.id, "reject")}>Отклонить</button>
        </div>
      </article>)}
  </section>;
}
