import Link from "next/link";

export default function Footer() {
  return (
    <footer>
      <div className="footer-content">
        <div className="footer-block">
          <h3>Покупателям</h3>
          <p>
            Заказы подтверждаются продавцом. Оплата через Ozon оформляется
            отдельно в магазине продавца во ВКонтакте, не на этом сайте.
          </p>
          <Link href="/terms">Публичная оферта и условия продажи</Link>
          <Link href="/privacy">Политика обработки персональных данных</Link>
          <Link href="/personal-data-consent">Согласие на обработку данных</Link>
        </div>
        <div className="footer-block">
          <h3>Продавец</h3>
          <p>ИП Саржанов Андрей Радикович</p>
          <p>ИНН: 132610343597</p>
          <p>ОГРНИП: [указать]</p>
          <p>Адрес: [указать]</p>
        </div>
        <div className="footer-block">
          <h3>Контакты</h3>
          <a href="tel:+79603322235">+7 (960) 332-22-35</a>
          <a href="mailto:mf.tea@ya.ru">mf.tea@ya.ru</a>
          <p>Ежедневно, 10:00–20:00</p>
        </div>
        <div className="footer-block">
          <h3>Доставка</h3>
          <p>Ozon, оформление продавцом вручную.</p>
          <p>Стоимость и срок сообщаются до подтверждения заказа.</p>
        </div>
        <div className="footer-block">
          <h3>Мы в соцсетях</h3>
          <a href="https://t.me/mf_administration">Telegram</a>
          <a href="https://vk.ru/mftea">ВКонтакте</a>
        </div>
      </div>
      <div className="copyright">
        © 2026 MOON FLOWER · Юридические документы — проект, заполните реквизиты
        до начала продаж
      </div>
    </footer>
  );
}
