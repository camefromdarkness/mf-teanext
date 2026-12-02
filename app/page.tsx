import { Suspense } from "react";
import TeaStore from "@/components/TeaStore";
import { connection } from "next/server";
import { getTeas } from "@/lib/teas";
import { getMoyskladOrderAutoCancelHours } from "@/lib/order-policy";
import { getSaleBannerSettings } from "@/lib/sale-banner";

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="catalog-empty" aria-busy="true">
          <p>Загружаем каталог…</p>
        </main>
      }
    >
      <TeaCatalog />
    </Suspense>
  );
}

async function TeaCatalog() {
  await connection();
  const [teas, autoCancelHours, saleBanner] = await Promise.all([
    getTeas(),
    Promise.resolve(getMoyskladOrderAutoCancelHours()),
    getSaleBannerSettings(),
  ]);
  return (
    <TeaStore
      teas={teas}
      autoCancelHours={autoCancelHours}
      saleBanner={saleBanner}
    />
  );
}
