import { Suspense } from "react";
import Link from "next/link";
import PaymentReturnStatus from "./PaymentReturnStatus";

type PaymentSearchParams = Promise<{
  orderId?: string;
  result?: string;
  token?: string;
}>;

async function PaymentReturnContent({
  searchParams,
}: {
  searchParams: PaymentSearchParams;
}) {
  const params = await searchParams;
  const orderId = params.orderId ?? "";
  return orderId ? (
    <PaymentReturnStatus
      orderId={orderId}
      result={params.result ?? ""}
      token={params.token ?? ""}
    />
  ) : (
    <p>Не удалось определить заказ.</p>
  );
}

export default function PaymentReturnPage({
  searchParams,
}: {
  searchParams: PaymentSearchParams;
}) {
  return (
    <main style={{ maxWidth: 620, margin: "80px auto", padding: "0 24px", color: "#eee" }}>
      <h1>Оплата заказа</h1>
      <Suspense fallback={<p>Проверяем статус оплаты…</p>}>
        <PaymentReturnContent searchParams={searchParams} />
      </Suspense>
      <p><Link href="/account">Перейти в личный кабинет</Link></p>
      <p><Link href="/">Вернуться в магазин</Link></p>
    </main>
  );
}
