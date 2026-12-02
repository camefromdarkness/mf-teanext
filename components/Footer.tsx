import Link from "next/link";

export default function Footer() {
  return (
    <footer>
      <div className="footer-content">
        <div className="footer-block">
          <h3>О нас</h3>
          <p>
            Ищете настоящий китайский чай, который дарит вкус, энергию и
            удовольствие? Добро пожаловать в Moon Flower Tea.
          </p>
          <Link href="/terms">Условия пользования</Link>
          <Link href="/privacy">Обработка персональных данных</Link>
          <Link href="/personal-data-consent">Согласие на обработку данных</Link>
        </div>
        <div className="footer-block">
          <h3>Контакты</h3>
          <a href="tel:+79603322235">+7 (960) 332-22-35</a>
          <a href="mailto:mf.tea@ya.ru">mf.tea@ya.ru</a>
        </div>
        <div className="footer-block">
          <h3>Соцсети</h3>
          <a href="https://t.me/mf_administration">Telegram</a>
          <a href="https://vk.ru/mftea">ВКонтакте</a>
        </div>
        <div className="footer-block">
          <h3>Режим работы</h3>
          <p>Ежедневно</p>
          <p>10:00–20:00</p>
        </div>
        <div className="footer-block">
          <h3>Доставка</h3>
          <p>ТК СДЭК</p>
          <p>ОЗОН</p>
        </div>
      </div>
      <div className="copyright">© 2026 MOON FLOWER</div>
    </footer>
  );
}
