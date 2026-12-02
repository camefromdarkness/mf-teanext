"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_SALE_BANNER,
  type SaleBannerSettings,
} from "@/data/sale-banner";

const fields: {
  key: keyof Pick<
    SaleBannerSettings,
    "title" | "marqueeSale" | "marqueeEvent" | "subtitle"
  >;
  label: string;
  max: number;
}[] = [
  { key: "title", label: "Заголовок для доступности", max: 200 },
  { key: "marqueeSale", label: "Текст акции", max: 100 },
  { key: "marqueeEvent", label: "Текст события", max: 100 },
  { key: "subtitle", label: "Подпись под строкой", max: 200 },
];

function isSaleBannerSettings(value: unknown): value is SaleBannerSettings {
  if (typeof value !== "object" || value === null) return false;
  const settings = value as Record<string, unknown>;
  return (
    typeof settings.title === "string" &&
    typeof settings.marqueeSale === "string" &&
    typeof settings.marqueeEvent === "string" &&
    typeof settings.subtitle === "string" &&
    typeof settings.background === "string" &&
    typeof settings.textColor === "string" &&
    typeof settings.accentColor === "string" &&
    typeof settings.isVisible === "boolean"
  );
}

export default function AdminBannerEditor() {
  const [settings, setSettings] =
    useState<SaleBannerSettings>(DEFAULT_SALE_BANNER);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/sale-banner", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok) {
          const message =
            typeof result === "object" &&
            result !== null &&
            "error" in result &&
            typeof result.error === "string"
              ? result.error
              : "Не удалось загрузить настройки баннера.";
          throw new Error(message);
        }
        if (!isSaleBannerSettings(result)) {
          throw new Error("Сервер вернул некорректные настройки баннера.");
        }
        setSettings(result);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        console.error("Не удалось загрузить настройки баннера.", cause);
        setError(
          cause instanceof Error
            ? cause.message
            : "Не удалось загрузить настройки баннера.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  function update<K extends keyof SaleBannerSettings>(
    key: K,
    value: SaleBannerSettings[K],
  ) {
    setSettings((current) => ({ ...current, [key]: value }));
    setNotice("");
  }

  async function save() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/sale-banner", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const message =
          typeof result === "object" &&
          result !== null &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : "Не удалось сохранить настройки баннера.";
        throw new Error(message);
      }
      if (!isSaleBannerSettings(result)) {
        throw new Error("Сервер вернул некорректные настройки баннера.");
      }
      setSettings(result);
      setNotice("Настройки сохранены.");
    } catch (cause) {
      console.error("Не удалось сохранить настройки баннера.", cause);
      setError(
        cause instanceof Error
          ? cause.message
          : "Не удалось сохранить настройки баннера.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <section className="admin-banner-editor" aria-busy="true">
        <p>Загружаем настройки баннера…</p>
      </section>
    );
  }

  return (
    <section
      className="admin-banner-editor"
      aria-label="Настройки верхнего баннера"
    >
      <div className="admin-banner-heading">
        <div>
          <p className="tea-category-label">ОФОРМЛЕНИЕ САЙТА</p>
          <h2>Верхний баннер</h2>
        </div>
        <label className="admin-banner-visibility">
          <input
            type="checkbox"
            checked={settings.isVisible}
            onChange={(event) => update("isVisible", event.target.checked)}
          />
          <span>Показывать на сайте</span>
        </label>
      </div>

      <div
        className="admin-banner-preview"
        style={{
          backgroundColor: settings.background,
          color: settings.textColor,
          borderColor: settings.accentColor,
        }}
      >
        <span className="admin-banner-preview-label">Предпросмотр</span>
        <strong>{settings.title}</strong>
        <div
          className="admin-banner-preview-marquee"
          style={{ borderColor: settings.accentColor }}
        >
          <span style={{ color: settings.accentColor }}>
            {settings.marqueeSale}
          </span>
          <span aria-hidden="true">✦</span>
          <span style={{ color: settings.accentColor }}>
            {settings.marqueeEvent}
          </span>
        </div>
        <p>{settings.subtitle}</p>
      </div>

      <div className="admin-banner-fields">
        {fields.map((field) => (
          <label key={field.key}>
            <span>{field.label}</span>
            <input
              maxLength={field.max}
              value={settings[field.key]}
              onChange={(event) => update(field.key, event.target.value)}
            />
          </label>
        ))}
      </div>

      <fieldset className="admin-banner-color-settings">
        <legend>Цветовая тема</legend>
        <div className="admin-banner-colors">
          {(
            [
              ["background", "Фон баннера"],
              ["textColor", "Основной текст"],
              ["accentColor", "Акцент и выделение"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              <span>{label}</span>
              <span className="admin-banner-color-value">
                <input
                  type="color"
                  value={settings[key]}
                  onChange={(event) => update(key, event.target.value)}
                />
                <code>{settings[key]}</code>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="admin-success" role="status">
          {notice}
        </p>
      )}
      <button
        type="button"
        className="admin-save-button"
        onClick={save}
        disabled={saving}
      >
        {saving ? "Сохраняем…" : "Сохранить баннер"}
      </button>
    </section>
  );
}
