"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import styles from "./payment-return.module.css";

type PaymentState = "checking" | "paid" | "rejected" | "pending";

function StatusMark({ state }: { state: PaymentState }) {
  if (state === "checking" || state === "pending") {
    return <span className={`${styles.mark} ${styles.markPending}`} aria-hidden="true"><span /></span>;
  }
  return (
    <span className={`${styles.mark} ${state === "paid" ? styles.markPaid : styles.markRejected}`} aria-hidden="true">
      {state === "paid" ? (
        <svg viewBox="0 0 32 32" fill="none"><path d="m9 16.5 4.5 4.5L23.5 11" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      ) : (
        <svg viewBox="0 0 32 32" fill="none"><path d="m11 11 10 10m0-10L11 21" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
      )}
    </span>
  );
}

export default function PaymentReturnStatus({
  orderId,
  result,
  token,
}: {
  orderId: string;
  result: string;
  token: string;
}) {
  const [state, setState] = useState<PaymentState>("checking");
  const [attempt, setAttempt] = useState(0);

  const checkPayment = useCallback(async () => {
    setState("checking");
    try {
      const response = await fetch(
        `/api/orders/${encodeURIComponent(orderId)}/payment?token=${encodeURIComponent(token)}&result=${encodeURIComponent(result)}`,
        { cache: "no-store", signal: AbortSignal.timeout(8_000) },
      );
      const data: unknown = await response.json();
      if (response.ok && typeof data === "object" && data !== null && "status" in data && typeof data.status === "string") {
        if (data.status === "PAID") {
          setState("paid");
          return true;
        }
        if (data.status === "REJECTED") {
          setState("rejected");
          return true;
        }
      }
    } catch {
      // The payment notification can arrive shortly after Ozon redirects back.
    }
    return false;
  }, [orderId, result, token]);

  useEffect(() => {
    let active = true;
    let tries = 0;
    const startedAt = Date.now();
    let timer: number | undefined;
    const poll = async () => {
      const complete = await checkPayment();
      if (!active || complete) return;
      tries += 1;
      if (tries < 10 && Date.now() - startedAt < 25_000) {
        timer = window.setTimeout(poll, 2000);
      } else {
        setState("pending");
      }
    };
    void poll();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [checkPayment, attempt]);

  const content = {
    checking: {
      eyebrow: "Проверяем платёж",
      title: "Секунду, уточняем статус",
      description: "Ozon передаёт результат оплаты. Обычно это занимает несколько секунд.",
    },
    paid: {
      eyebrow: "Платёж подтверждён",
      title: "Спасибо за заказ!",
      description: "Оплата прошла успешно. Мы уже получили ваш заказ и скоро начнём его собирать.",
    },
    rejected: {
      eyebrow: "Платёж не завершён",
      title: "Заказ отменён",
      description: "Оплата не прошла или была отменена. Если деньги списались, напишите нам — мы всё проверим.",
    },
    pending: {
      eyebrow: "Платёж обрабатывается",
      title: "Пока нет подтверждения",
      description: "Ozon ещё не прислал итоговый статус. Проверьте его чуть позже в личном кабинете или обновите проверку.",
    },
  }[state];

  return (
    <section className={styles.card} aria-live="polite" aria-atomic="true">
      <div className={styles.cardTop}>
        <Image src="/logo.png" alt="" className={styles.logo} width={120} height={120} priority />
        <span className={styles.brandName}>MOON FLOWER</span>
      </div>
      <div className={styles.statusContent}>
        <StatusMark state={state} />
        <p className={styles.eyebrow}>{content.eyebrow}</p>
        <h1>{content.title}</h1>
        <p className={styles.description}>{content.description}</p>
        <div className={styles.orderInfo}>
          <span>Номер заказа</span>
          <strong>WEB-{orderId.slice(-8).toUpperCase()}</strong>
        </div>
        {state === "pending" && (
          <button className={styles.retry} onClick={() => setAttempt((value) => value + 1)} type="button">
            Проверить ещё раз
          </button>
        )}
      </div>
      <div className={styles.cardBottom}>
        <span>Если нужна помощь с заказом</span>
        <a href="mailto:mf-tea@yandex.ru">mf-tea@yandex.ru</a>
      </div>
    </section>
  );
}
