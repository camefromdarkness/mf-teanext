import { NextResponse } from "next/server";
import { authorizeStaff } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const access = await authorizeStaff();
  if (!access.authorized) return access.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Некорректный запрос." }, { status: 400 }); }
  if (typeof body !== "object" || body === null || !("decision" in body) ||
      (body.decision !== "approve" && body.decision !== "reject")) {
    return NextResponse.json({ error: "Выберите решение модерации." }, { status: 400 });
  }
  const { id } = await context.params;
  const existing = await prisma.review.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!existing) return NextResponse.json({ error: "Отзыв не найден." }, { status: 404 });
  if (existing.status !== "PENDING") return NextResponse.json({ error: "Отзыв уже обработан." }, { status: 409 });
  const approved = body.decision === "approve";
  const updated = await prisma.review.update({
    where: { id },
    data: {
      status: approved ? "APPROVED" : "REJECTED",
      moderatedAt: new Date(),
      moderatedById: access.staff.id,
      publishedAt: approved ? new Date() : null,
    },
    select: { id: true, status: true },
  });
  return NextResponse.json(updated);
}
