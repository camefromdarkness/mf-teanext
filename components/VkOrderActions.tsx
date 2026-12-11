"use client";

import { useState } from "react";
import { VK_CUSTOMER_URL } from "@/lib/order-message";

export default function VkOrderActions({ message }: { message: string }) {
  const [copyStatus, setCopyStatus] = useState("");

  async function copyAndOpen() {
    try {
      await navigator.clipboard.writeText(message);
      window.location.assign(VK_CUSTOMER_URL);
    } catch (error) {
      console.error("Не удалось скопировать текст заказа и открыть VK.", error);
      setCopyStatus(
        "Не удалось скопировать автоматически. Выделите текст ниже, скопируйте его и откройте диалог VK.",
      );
    }
  }

  return (
    <div className="vk-order-actions">
      <button type="button" onClick={() => void copyAndOpen()}>
        Скопировать заказ и открыть диалог VK
      </button>
      <a href={VK_CUSTOMER_URL} target="_blank" rel="noreferrer">
        Открыть диалог отдельно
      </a>
      <p role="status">
        {copyStatus ||
          "В диалоге вставьте скопированный текст и нажмите «Отправить»."}
      </p>
      <details>
        <summary>Показать текст заказа</summary>
        <textarea
          readOnly
          value={message}
          aria-label="Текст заказа для сообщения VK"
          onFocus={(event) => event.currentTarget.select()}
        />
      </details>
    </div>
  );
}
