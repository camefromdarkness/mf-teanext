"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const DEFAULT_SITE_LOGO_URL = "/logo.png";

async function getError(response: Response) {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") {
      return body.error;
    }
  } catch {
    // Keep a useful fallback when the response is not JSON.
  }
  return "Не удалось выполнить запрос.";
}

export default function AdminDesignPanel() {
  const [logoUrl, setLogoUrl] = useState(DEFAULT_SITE_LOGO_URL);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/design", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(await getError(response));
        const data: unknown = await response.json();
        if (
          typeof data !== "object" || data === null ||
          !("logoUrl" in data) || typeof data.logoUrl !== "string"
        ) throw new Error("Сервер вернул некорректные настройки.");
        if (active) setLogoUrl(data.logoUrl);
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : "Не удалось загрузить логотип.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  async function saveLogo() {
    if (!selectedFile || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.set("file", selectedFile);
      const uploadResponse = await fetch("/api/admin/images", { method: "POST", body: form });
      if (!uploadResponse.ok) throw new Error(await getError(uploadResponse));
      const uploaded: unknown = await uploadResponse.json();
      if (typeof uploaded !== "object" || uploaded === null || !("url" in uploaded) || typeof uploaded.url !== "string") {
        throw new Error("Не удалось получить адрес загруженного логотипа.");
      }

      const saveResponse = await fetch("/api/admin/design", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logoUrl: uploaded.url }),
      });
      if (!saveResponse.ok) throw new Error(await getError(saveResponse));
      const saved: unknown = await saveResponse.json();
      if (typeof saved !== "object" || saved === null || !("logoUrl" in saved) || typeof saved.logoUrl !== "string") {
        throw new Error("Сервер сохранил логотип с некорректным ответом.");
      }
      setLogoUrl(saved.logoUrl);
      setSelectedFile(null);
      setNotice("Логотип сохранён. Обновите витрину, чтобы увидеть его в шапке.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось сохранить логотип.");
    } finally {
      setSaving(false);
    }
  }

  async function restoreDefaultLogo() {
    if (saving || loading || logoUrl === DEFAULT_SITE_LOGO_URL) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/design", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logoUrl: DEFAULT_SITE_LOGO_URL }),
      });
      if (!response.ok) throw new Error(await getError(response));
      setLogoUrl(DEFAULT_SITE_LOGO_URL);
      setSelectedFile(null);
      setNotice("Стандартный логотип восстановлен.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось восстановить логотип.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-design-panel" role="tabpanel" id="admin-design-panel" aria-labelledby="admin-design-tab">
      <div className="admin-design-heading">
        <div>
          <p className="admin-design-eyebrow">Внешний вид магазина</p>
          <h2>Общий дизайн</h2>
          <p>Настройте логотип, который показывается в шапке сайта.</p>
        </div>
      </div>

      <div className="admin-design-card">
        <div className="admin-design-card-copy">
          <h3>Логотип сайта</h3>
          <p>Поддерживаются PNG, JPG и WebP до 8 МБ. Логотип автоматически вписывается в шапку с сохранением пропорций.</p>
        </div>
        <div className="admin-design-preview" aria-label="Предпросмотр логотипа">
          {(previewUrl || logoUrl) && (
            <Image
              src={previewUrl || logoUrl}
              alt="Предпросмотр логотипа MF-TEA"
              width={280}
              height={160}
              unoptimized={Boolean(previewUrl)}
              className="admin-design-preview-image"
            />
          )}
        </div>
        <label className="admin-design-file-label">
          Выбрать изображение
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(event) => {
              setSelectedFile(event.currentTarget.files?.[0] ?? null);
              setError("");
              setNotice("");
            }}
            disabled={saving || loading}
          />
        </label>
        <div className="admin-design-actions">
          <button type="button" onClick={() => void saveLogo()} disabled={!selectedFile || saving || loading}>
            {saving ? "Сохраняем…" : "Сохранить логотип"}
          </button>
          <button type="button" className="admin-design-reset" onClick={() => void restoreDefaultLogo()} disabled={saving || loading || logoUrl === DEFAULT_SITE_LOGO_URL}>
            Вернуть стандартный
          </button>
        </div>
        {loading && <p className="admin-design-message">Загружаем настройки…</p>}
        {error && <p className="admin-error" role="alert">{error}</p>}
        {notice && <p className="admin-design-message" role="status">{notice}</p>}
      </div>
    </section>
  );
}
