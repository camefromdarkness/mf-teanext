import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import "./reviews.css";

export const metadata: Metadata = { title: "Отзывы покупателей", description: "Отзывы покупателей MOON FLOWER о китайском чае." };

export default function ReviewsPage() {
  return (
    <Suspense fallback={<main className="reviews-page"><p>Загружаем отзывы…</p></main>}>
      <ReviewsContent />
    </Suspense>
  );
}

async function ReviewsContent() {
  await connection();
  const reviews = await prisma.review.findMany({
    where: { status: "APPROVED" },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
    take: 100,
    select: { id: true, rating: true, text: true, authorName: true, publishedAt: true, tea: { select: { name: true } } },
  });
  const average = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;
  return <main className="reviews-page">
    <Link href="/" className="reviews-back">← В каталог</Link>
    <p className="reviews-eyebrow">MOON FLOWER</p>
    <h1>Отзывы покупателей</h1>
    {reviews.length > 0 ? <p className="reviews-summary">Средняя оценка {average.toFixed(1)} из 5 · {reviews.length} отзывов</p> : <p className="reviews-empty">Пока нет опубликованных отзывов. Будем рады вашему первому впечатлению!</p>}
    <div className="reviews-list">{reviews.map((review) => <article className="review-card" key={review.id}>
      <div className="review-card-top"><strong>{review.authorName}</strong><span>{"★".repeat(review.rating)}{"☆".repeat(5-review.rating)}</span></div>
      <p>{review.text}</p><small>{review.tea.name}{review.publishedAt ? " · " + review.publishedAt.toLocaleDateString("ru-RU") : ""}</small>
    </article>)}</div>
  </main>;
}
