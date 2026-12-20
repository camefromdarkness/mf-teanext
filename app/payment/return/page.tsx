import Link from "next/link";
import PaymentReturnStatus from "./PaymentReturnStatus";

export default async function PaymentReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ orderId?: string; result?: string }>;
}) {
  const params = await searchParams;
  const orderId = params.orderId ?? "";
  return (
    <main style={{ maxWidth: 620, margin: "80px auto", padding: "0 24px", color: "#eee" }}>
      <h1>Оплата заказа</h1>
      {orderId ? <PaymentReturnStatus orderId={orderId} result={params.result ?? ""} /> : <p>Не удалось определить заказ.</p>}
      <p><Link href="/account">Перейти в личный кабинет</Link></p>
      <p><Link href="/">Вернуться в магазин</Link></p>
    </main>
  );
}
