import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { cancelOzonCheckoutOrder, getOzonCheckoutOrderStatus } from "@/lib/ozon-acquiring";
import { markOzonOrderCancelled, markOzonOrderPaid } from "@/lib/ozon-order-status";
import { verifyPaymentStatusToken } from "@/lib/payment-status-token";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const { id } = await context.params;
  const searchParams = new URL(request.url).searchParams;
  const token = searchParams.get("token");
  const failedReturn = searchParams.get("result") === "fail";
  const hasValidPaymentToken = verifyPaymentStatusToken(id, token);
  const order = await prisma.order.findFirst({
    where: { id },
    select: { id: true, userId: true, status: true, ozonOrderId: true },
  });
  if (!order) return NextResponse.json({ error: "Заказ не найден." }, { status: 404 });
  const sessionUserId = session?.user?.id;
  const isOwner = Boolean(sessionUserId && order.userId === sessionUserId);
  if (!isOwner && !hasValidPaymentToken) {
    return NextResponse.json({ error: "Нет доступа к статусу заказа." }, { status: 401 });
  }

  if ((isOwner || hasValidPaymentToken) && order.status === "PENDING" && order.ozonOrderId) {
    try {
      const ozonStatus = await getOzonCheckoutOrderStatus(
        order.ozonOrderId,
        `mf-web-${order.id}`,
      );
      if (ozonStatus === "STATUS_PAID") {
        await markOzonOrderPaid(order.id, order.ozonOrderId);
      } else if (ozonStatus === "STATUS_CANCELED" || ozonStatus === "STATUS_EXPIRED") {
        await markOzonOrderCancelled(order.id);
      } else if (failedReturn && ["STATUS_NEW", "STATUS_PAYMENT_PENDING"].includes(ozonStatus)) {
        await cancelOzonCheckoutOrder(order.ozonOrderId);
        await markOzonOrderCancelled(order.id);
      }
    } catch (error) {
      console.error(`Не удалось проверить оплату заказа ${order.id} в Ozon.`, error);
    }
  }

  const current = await prisma.order.findUnique({
    where: { id: order.id },
    select: { status: true },
  });
  return NextResponse.json({ status: current?.status ?? order.status });
}
