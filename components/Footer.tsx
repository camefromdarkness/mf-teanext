import Image from "next/image";
import Link from "next/link";

export default function Footer() {
  return (
    <footer>
      <div className="footer-content">
        <div className="footer-brand">
          <p className="footer-brand-name">MF-TEA</p>
          <p className="footer-brand-tagline">Настоящий китайский чай</p>
        </div>

        <div className="footer-middle">
          <div className="footer-block">
            <h3>Покупателям</h3>
            <Link href="/payment-delivery">Оплата и доставка</Link>
            <Link href="/returns">Возврат товаров</Link>
            <Link href="/requisites">Контакты и реквизиты</Link>
          </div>
          <div className="footer-block">
            <h3>Правовая информация</h3>
            <Link href="/terms">Публичная оферта</Link>
            <Link href="/privacy">Политика персональных данных</Link>
            <Link href="/personal-data-consent">Согласие на обработку данных</Link>
          </div>
        </div>

        <div className="footer-details">
          <a href="tel:+79510549280">+7 (951) 054-92-80</a>
          <a href="mailto:mf-tea@yandex.ru">mf-tea@yandex.ru</a>
          <p>ИП Саржанов Андрей Радикович</p>
          <p>ИНН 132610343597 · ОГРНИП 317132600001448</p>
        </div>
      </div>

      <div className="footer-bottom">
        <p>© 2026 MF-TEA</p>
        <div className="payment-badges">
          <div className="payment-badge-frame">
            <Image
              className="payment-badge payment-badge--ozon"
              src="/ozon-bank-logo.svg"
              alt="Ozon Банк"
              width={130}
              height={20}
            />
          </div>
          <div className="payment-badge-frame">
            <Image
              className="payment-badge payment-badge--sbp"
              src="/sbp-logo.svg"
              alt="Система быстрых платежей"
              width={108}
              height={43}
            />
          </div>
          <div className="payment-badge-frame">
            <Image
              className="payment-badge payment-badge--mir"
              src="/mir-logo.svg"
              alt="Платёжная система «Мир»"
              width={90}
              height={14}
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
