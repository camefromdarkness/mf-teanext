"use client";

import { useState } from "react";
import { VK_CUSTOMER_URL } from "@/lib/order-message";

export default function VkOrderActions({ message }: { message: string }) {
  const [copyStatus, setCopyStatus] = useState("");

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopyStatus("Текст заказа скопирован. Вставьте его в сообщении VK.");
    } catch (error) {
      console.error("Не удалось скопировать текст заказа.", error);
      setCopyStatus("Не удалось скопировать автоматически. Выделите текст ниже.");
    }
  }

  return (
    <div className="vk-order-actions">
      <button type="button" onClick={() => void copyMessage()}>
        Скопировать текст заказа
      </button>
      <a href={VK_CUSTOMER_URL} target="_blank" rel="noreferrer">
        Открыть диалог во VK
      </a>
      <p role="status">
        {copyStatus || "Вставьте скопированный текст в диалог и отправьте его."}
      </p>
      <details>
        <summary>Показать текст заказа</summary>
        <textarea readOnly value={message} aria-label="Текст заказа для сообщения VK" />
      </details>
    </div>
  );
}
