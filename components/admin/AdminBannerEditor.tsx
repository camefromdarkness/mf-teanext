"use client";

import { useEffect, useState } from "react";

type Settings = {
  title: string;
  marqueeSale: string;
  marqueeEvent: string;
  subtitle: string;
  background: string;
  textColor: string;
  accentColor: string;
  isVisible: boolean;
};

const defaults: Settings = {
  title: "Распродажа 11.11 — Чёрная пятница 11.11",
  marqueeSale: "РАСПРОДАЖА 11.11",
  marqueeEvent: "ЧЁРНАЯ ПЯТНИЦА 11.11",
  subtitle: "Скидки на выбранные чаи",
  background: "#100c17",
  textColor: "#ffffff",
  accentColor: "#d6bd7f",
  isVisible: true,
};

const fields: { key: keyof Pick<Settings, "title" | "marqueeSale" | "marqueeEvent" | "subtitle">; label: string; max: number }[] = [
  { key: "title", label: "Заголовок для доступности и поисковиков", max: 200 },
  { key: "marqueeSale", label: "Первый текст бегущей строки", max: 100 },
  { key: "marqueeEvent", label: "Второй текст бегущей строки", max: 100 },
  { key: "subtitle", label: "Подпись под строкой", max: 200 },
];

export default function AdminBannerEditor() {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/sale-banner", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Не удалось загрузить настройки.");
        const data = await response.json();
        if (active) setSettings({
          title: data.title, marqueeSale: data.marqueeSale, marqueeEvent: data.marqueeEvent,
          subtitle: data.subtitle, background: data.background, textColor: data.textColor,
          accentColor: data.accentColor,
          isVisible: data.isVisible !== false,
        });
      })
      .catch(() => { if (active) setError("Не удалось загрузить настройки баннера."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
    setNotice("");
  }

  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/sale-banner", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Не удалось сохранить настройки.");
      setSettings({
        title: result.title, marqueeSale: result.marqueeSale, marqueeEvent: result.marqueeEvent,
        subtitle: result.subtitle, background: result.background, textColor: result.textColor,
        accentColor: result.accentColor,
        isVisible: result.isVisible !== false,
      });
      setNotice("Настройки сохранены.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сохранить настройки.");
    } finally { setSaving(false); }
  }

  if (loading) return <section className="admin-banner-editor"><p>Загружаем настройки баннера…</p></section>;

  return (
    <section className="admin-banner-editor" aria-label="Настройки верхнего баннера">
      <label className="admin-banner-visibility">
        <input type="checkbox" checked={settings.isVisible} onChange={(event) => update("isVisible", event.target.checked)} />
        <span>Показывать верхний баннер на сайте</span>
      </label>
      <div className="admin-banner-preview" style={{ background: settings.background, color: settings.textColor, borderColor: settings.accentColor }}>
        <strong>{settings.title}</strong>
        <div style={{ borderColor: settings.accentColor }}>
          <span style={{ color: settings.accentColor }}>{settings.marqueeSale}</span>
          <span> ✦ </span>
          <span style={{ color: settings.accentColor }}>{settings.marqueeEvent}</span>
        </div>
        <p>{settings.subtitle}</p>
      </div>
      <div className="admin-banner-fields">
        {fields.map((field) => (
          <label key={field.key}>
            <span>{field.label}</span>
            <input maxLength={field.max} value={settings[field.key]} onChange={(event) => update(field.key, event.target.value)} />
          </label>
        ))}
      </div>
      <h3>Цвета</h3>
      <div className="admin-banner-colors">
        {([
          ["background", "Фон"],
          ["textColor", "Основной текст"],
          ["accentColor", "Акцент и выделение"],
        ] as const).map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <input type="color" value={settings[key]} onChange={(event) => update(key, event.target.value)} />
            <code>{settings[key]}</code>
          </label>
        ))}
      </div>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {notice && <p className="admin-success" role="status">{notice}</p>}
      <button type="button" className="admin-primary-button" onClick={save} disabled={saving}>
        {saving ? "Сохраняем…" : "Сохранить баннер"}
      </button>
    </section>
  );
}
