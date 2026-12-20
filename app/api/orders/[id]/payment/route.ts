import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Требуется вход." }, { status: 401 });
  const { id } = await context.params;
  const order = await prisma.order.findFirst({
    where: { id, userId: session.user.id },
    select: { status: true },
  });
  if (!order) return NextResponse.json({ error: "Заказ не найден." }, { status: 404 });
  return NextResponse.json({ status: order.status });
}
