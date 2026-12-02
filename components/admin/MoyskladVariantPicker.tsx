"use client";

import { useEffect, useState } from "react";
import { readResponseError } from "@/components/admin/admin-utils";
import type { MoyskladProduct } from "@/components/admin/types";

export default function MoyskladVariantPicker({
  value,
  onChange,
  disabled,
}: {
  value: string | null;
  onChange: (product: MoyskladProduct | null) => void;
  disabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const [selectedName, setSelectedName] = useState("");
  const [results, setResults] = useState<MoyskladProduct[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!value) return;

    const controller = new AbortController();
    fetch(`/api/admin/moysklad/products?id=${encodeURIComponent(value)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readResponseError(response));
        const product = (await response.json()) as MoyskladProduct;
        setSelectedName(product.name);
      })
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        console.error("Не удалось получить привязанную граммовку МойСклад.", requestError);
        setSelectedName("");
      });

    return () => controller.abort();
  }, [value]);

  useEffect(() => {
    const search = query.trim();
    if (search.length < 2) return;

    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      setBusy(true);
      setError("");
      try {
        const response = await fetch(
          `/api/admin/moysklad/products?q=${encodeURIComponent(search)}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error(await readResponseError(response));
        setResults((await response.json()) as MoyskladProduct[]);
      } catch (requestError) {
        if (controller.signal.aborted) return;
        console.error("Не удалось выполнить поиск граммовки в МойСклад.", requestError);
        setError("Не удалось подключиться к МойСклад.");
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [query]);

  return (
    <div className="admin-moysklad-link">
      <label>
        Позиция МойСклад для этой фасовки
        <input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setResults([]);
            setError("");
          }}
          placeholder="Название или код"
          autoComplete="off"
          disabled={disabled}
        />
      </label>
      {value ? (
        <p>Связано: {selectedName || value}</p>
      ) : (
        <p>Выберите отдельный товар МойСклад с остатком в штуках этой фасовки.</p>
      )}
      {value && (
        <button
          type="button"
          className="admin-secondary-button"
          disabled={disabled}
          onClick={() => onChange(null)}
        >
          Убрать связь
        </button>
      )}
      {busy && <p role="status">Ищем в МойСклад…</p>}
      {error && <p className="admin-error" role="alert">{error}</p>}
      {results.length > 0 && (
        <div className="admin-moysklad-results" role="listbox" aria-label="Товары МойСклад">
          {results.map((product) => (
            <button
              type="button"
              className="admin-secondary-button"
              key={product.id}
              role="option"
              aria-selected={value === product.id}
              disabled={disabled}
              onClick={() => {
                onChange(product);
                setSelectedName(product.name);
                setQuery("");
                setResults([]);
              }}
            >
              <span>{product.name}</span>
              <small>{product.code ? `Артикул: ${product.code}` : "Без артикула"}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
