import { NextResponse, connection } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  await connection();
  const params = new URL(request.url).searchParams;
  const rawTeaId = params.get("teaId");
  const rawLimit = params.get("limit") ?? "30";
  const limit = Number(rawLimit);
  if (!/^[1-9]\d*$/.test(rawLimit) || !Number.isSafeInteger(limit) || limit > 100) {
    return NextResponse.json({ error: "Некорректный лимит." }, { status: 400 });
  }
  const teaId = rawTeaId === null ? undefined : Number(rawTeaId);
  if (rawTeaId !== null && (!Number.isSafeInteger(teaId) || (teaId ?? 0) < 1)) {
    return NextResponse.json({ error: "Некорректный товар." }, { status: 400 });
  }
  const reviews = await prisma.review.findMany({
    where: { status: "APPROVED", ...(teaId ? { teaId } : {}) },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: { id: true, rating: true, text: true, authorName: true, publishedAt: true, tea: { select: { id: true, name: true } } },
  });
  return NextResponse.json(reviews, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Войдите в аккаунт." }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Некорректный запрос." }, { status: 400 }); }
  if (typeof body !== "object" || body === null ||
      !("orderItemId" in body) || typeof body.orderItemId !== "string" || body.orderItemId.length > 100 ||
      !("rating" in body) || typeof body.rating !== "number" || !Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5 ||
      !("text" in body) || typeof body.text !== "string" || body.text.trim().length < 10 || body.text.trim().length > 2000 ||
      !("authorName" in body) || typeof body.authorName !== "string" || body.authorName.trim().length < 2 || body.authorName.trim().length > 80 ||
      !("publicationConsent" in body) || body.publicationConsent !== true) {
    return NextResponse.json({ error: "Проверьте оценку, текст (от 10 до 2000 символов), имя и согласие на публикацию." }, { status: 400 });
  }

  const item = await prisma.orderItem.findFirst({
    where: { id: body.orderItemId, order: { userId: session.user.id, status: "PAID" } },
    select: { id: true, teaId: true, order: { select: { status: true } } },
  });
  if (!item || item.teaId === null) return NextResponse.json({ error: "Отзыв доступен только для товара из подтверждённого заказа." }, { status: 403 });

  try {
    const review = await prisma.review.create({
      data: {
        orderItemId: item.id, teaId: item.teaId, userId: session.user.id,
        rating: body.rating as number, text: body.text.trim(),
        authorName: body.authorName.trim(), publicationConsentAt: new Date(),
      },
      select: { id: true, status: true },
    });
    return NextResponse.json(review, { status: 201 });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "Для этой позиции заказа отзыв уже отправлен." }, { status: 409 });
    }
    console.error("Не удалось сохранить отзыв.", error);
    return NextResponse.json({ error: "Не удалось отправить отзыв." }, { status: 500 });
  }
}
