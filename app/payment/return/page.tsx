import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import PaymentReturnStatus from "./PaymentReturnStatus";
import styles from "./payment-return.module.css";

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
    <section className={styles.card}>
      <div className={styles.cardTop}>
        <Image src="/logo.png" alt="" className={styles.logo} width={120} height={120} priority />
        <span className={styles.brandName}>MOON FLOWER</span>
      </div>
      <div className={styles.statusContent}>
        <p className={styles.eyebrow}>Не нашли заказ</p>
        <h1>Не удалось определить заказ</h1>
        <p className={styles.description}>Откройте страницу из сообщения Ozon или перейдите в личный кабинет, чтобы посмотреть свои заказы.</p>
      </div>
    </section>
  );
}

export default function PaymentReturnPage({
  searchParams,
}: {
  searchParams: PaymentSearchParams;
}) {
  return (
    <main className={styles.page}>
      <Suspense fallback={<p>Проверяем статус оплаты…</p>}>
        <PaymentReturnContent searchParams={searchParams} />
      </Suspense>
      <nav className={styles.links} aria-label="Дополнительные ссылки">
        <Link href="/account">Личный кабинет</Link>
        <span className={styles.separator}>·</span>
        <Link href="/">Вернуться в магазин</Link>
      </nav>
    </main>
  );
}
