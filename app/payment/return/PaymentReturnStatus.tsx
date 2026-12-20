"use client";

import { useEffect, useState } from "react";

export default function PaymentReturnStatus({ orderId, result }: { orderId: string; result: string }) {
  const [status, setStatus] = useState("Проверяем статус оплаты…");

  useEffect(() => {
    let active = true;
    let attempt = 0;
    async function check() {
      try {
        const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}/payment`, { cache: "no-store" });
        const data: unknown = await response.json();
        if (response.ok && typeof data === "object" && data !== null && "status" in data && typeof data.status === "string") {
          if (data.status === "PAID") {
            if (active) setStatus("Оплата прошла. Заказ принят.");
            return;
          }
          if (data.status === "REJECTED") {
            if (active) setStatus("Заказ отменён. Если оплата прошла, свяжитесь с магазином.");
            return;
          }
        }
      } catch {
        // Continue polling briefly; the notification may arrive just after the redirect.
      }
      attempt += 1;
      if (active && attempt < 10) window.setTimeout(check, 2000);
      else if (active) setStatus(result === "fail" ? "Оплата не завершена. Заказ можно проверить в личном кабинете." : "Платёж обрабатывается. Обновите страницу через минуту.");
    }
    void check();
    return () => { active = false; };
  }, [orderId, result]);

  return <p aria-live="polite">{status}</p>;
}
