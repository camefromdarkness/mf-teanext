export const VK_CUSTOMER_URL = "https://vk.ru/im/convo/394826039?tab=all";

type OrderMessage = {
  id: string;
  contactName: string | null;
  phoneNumber: string;
  total: number;
  items: {
    teaName: string;
    teaUnit: string;
    quantity: number;
    unitPrice: number;
  }[];
};

function formatPrice(value: number) {
  return value.toLocaleString("ru-RU");
}

export function buildOrderMessage(order: OrderMessage) {
  return [
    `Здравствуйте! Хочу подтвердить заказ №${order.id.slice(-8).toUpperCase()}.`,
    `Имя: ${order.contactName ?? "не указано"}`,
    `Телефон: ${order.phoneNumber}`,
    "",
    ...order.items.map((item, index) => {
      const unit = item.teaUnit.endsWith("г")
        ? ` (${item.teaUnit})`
        : ` ${item.teaUnit}`;
      const itemTotal = item.unitPrice * item.quantity;
      return `${index + 1}. ${item.teaName} — ${item.quantity} × ${formatPrice(item.unitPrice)} ₽${unit} = ${formatPrice(itemTotal)} ₽`;
    }),
    "",
    `Итого: ${formatPrice(order.total)} ₽`,
  ].join("\n");
}
