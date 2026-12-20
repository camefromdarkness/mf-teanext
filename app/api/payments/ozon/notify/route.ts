import { NextResponse } from "next/server";
import { verifyOzonNotification } from "@/lib/ozon-acquiring";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Некорректное уведомление." }, { status: 400 });
  }

  const notification = verifyOzonNotification(body);
  if (!notification || notification.currencyCode !== "643") {
    return NextResponse.json({ error: "Подпись уведомления не прошла проверку." }, { status: 401 });
  }

  if (!notification.extOrderID.startsWith("mf-web-")) {
    return NextResponse.json({ error: "Уведомление не соответствует заказу." }, { status: 409 });
  }
  const order = await prisma.order.findFirst({
    where: {
      ozonOrderId: notification.orderID,
      id: notification.extOrderID.replace(/^mf-web-/, ""),
    },
    select: { id: true, total: true, status: true },
  });
  if (!order || notification.amount !== order.total * 100) {
    return NextResponse.json({ error: "Уведомление не соответствует заказу." }, { status: 409 });
  }

  if (notification.status === "Completed" && order.status === "PENDING") {
    await prisma.order.updateMany({
      where: { id: order.id, status: "PENDING", ozonOrderId: notification.orderID },
      data: { status: "PAID" },
    });
  }
  return NextResponse.json({ ok: true });
}
