import Link from "next/link";

export const metadata = {
  title: "Контакты и реквизиты",
  description: "Контакты и реквизиты интернет-магазина MF-TEA.",
};

export default function RequisitesPage() {
  return (
    <main className="legal-page">
      <article className="legal-document">
        <Link className="legal-back-link" href="/">← Вернуться в каталог</Link>
        <p className="legal-eyebrow">Юридические документы · MF-TEA</p>
        <h1>Контакты и реквизиты</h1>
        <p className="legal-updated">Сведения актуальны на 11 декабря 2026 года</p>
        <section>
          <h2>Сведения о продавце</h2>
          <p><strong>Индивидуальный предприниматель Саржанов Андрей Радикович</strong><br/>ИНН: 132610343597<br/>ОГРНИП: 317132600001448</p>
          <p>Адрес регистрации: Удмуртская Республика, Игринский район, с. Зура, ул. Чапаева, д. 9.</p>
          <p>Адрес возврата товаров: Московская область, г. Домодедово, ул. 25 лет Октября, д. 2.</p>
        </section>
        <section><h2>Банковские реквизиты Продавца</h2>
          <p>Расчётный счёт: 40802810000000520640<br/>Банк: ООО «ОЗОН Банк»<br/>Корреспондентский счёт: 30101810645374525068<br/>БИК: 044525068<br/>ИНН банка: 9703077050</p>
        </section>
        <section><h2>Контакты</h2>
          <p>Телефон: <a href="tel:+79510549280">+7 (951) 054-92-80</a><br/>Электронная почта: <a href="mailto:mf-tea@yandex.ru">mf-tea@yandex.ru</a><br/>Сайт: <a href="https://mf-tea.ru/">https://mf-tea.ru/</a></p>
        </section>
        <nav className="legal-document-nav" aria-label="Юридические документы">
          <Link href="/terms">Публичная оферта</Link>
          <Link href="/payment-delivery">Оплата и доставка</Link>
          <Link href="/returns">Возврат товаров</Link>
        </nav>
      </article>
    </main>
  );
}
