"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import CartModal from "@/components/CartModal";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import SearchFilters from "@/components/SearchFilters";
import TeaCard from "@/components/TeaCard";
import TeaModal from "@/components/TeaModal";
import type { Tea } from "@/data/teas";
import type { CartLine } from "@/components/types";

const CART_STORAGE_KEY = "tea_cart";
const CART_UPDATED_EVENT = "moon-flower-cart-updated";

function subscribeToCart(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CART_UPDATED_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CART_UPDATED_EVENT, callback);
  };
}

function getCartSnapshot() {
  try {
    return window.localStorage.getItem(CART_STORAGE_KEY) ?? "[]";
  } catch (error) {
    console.error("Не удалось прочитать корзину из браузера.", error);
    return "[]";
  }
}

function parseCart(snapshot: string, teas: Tea[]): CartLine[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(snapshot);
  } catch (error) {
    console.error("Не удалось разобрать сохранённую корзину.", error);
    return [];
  }
  if (!Array.isArray(parsed)) {
    console.error("Сохранённая корзина имеет неверный формат.");
    return [];
  }

  return parsed.flatMap((item: unknown) => {
    if (
      typeof item !== "object" ||
      item === null ||
      !("id" in item) ||
      !("quantity" in item)
    ) {
      return [];
    }

    const { id, quantity } = item;
    const weightGrams =
      "weightGrams" in item && typeof item.weightGrams === "number"
        ? item.weightGrams
        : undefined;
    if (
      typeof id !== "number" ||
      typeof quantity !== "number" ||
      !Number.isInteger(id) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      !teas.some((tea) => tea.id === id) ||
      ("weightGrams" in item &&
        (!Number.isInteger(weightGrams) || (weightGrams ?? 0) < 1))
    ) {
      return [];
    }

    const tea = teas.find((item) => item.id === id);
    const variant = tea?.gramVariants.find(
      (item) => item.weightGrams === weightGrams,
    );
    if (
      !tea ||
      (tea.sellByWeight && !variant) ||
      (!tea.sellByWeight && weightGrams !== undefined)
    ) {
      return [];
    }
    const availableStock = tea.sellByWeight
      ? variant?.availableStock
      : tea.availableStock;
    if (typeof availableStock === "number" && Number.isFinite(availableStock)) {
      const cappedQuantity = Math.min(
        quantity,
        Math.max(0, Math.floor(availableStock)),
      );
      return cappedQuantity > 0
        ? [{ id, quantity: cappedQuantity, ...(weightGrams ? { weightGrams } : {}) }]
        : [];
    }

    return [{ id, quantity, ...(weightGrams ? { weightGrams } : {}) }];
  });
}

function updateCart(
  teas: Tea[],
  updater: (current: CartLine[]) => CartLine[],
) {
  try {
    const updatedCart = updater(parseCart(getCartSnapshot(), teas));
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(updatedCart));
    window.dispatchEvent(new Event(CART_UPDATED_EVENT));
  } catch (error) {
    console.error("Не удалось сохранить корзину в браузере.", error);
  }
}

export default function TeaStore({
  teas,
  autoCancelHours,
}: {
  teas: Tea[];
  autoCancelHours: number;
}) {
  const [currentTeas, setCurrentTeas] = useState(teas);
  const [search, setSearch] = useState("");
  const [activeType, setActiveType] = useState("all");
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedTea, setSelectedTea] = useState<Tea | null>(null);
  const [selectedWeight, setSelectedWeight] = useState<number | null>(null);
  const [teaClosing, setTeaClosing] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  useEffect(() => {
    let active = true;
    let refreshing = false;
    let interval: number | undefined;
    const refreshStock = async () => {
      if (!active || document.hidden || refreshing) return;
      refreshing = true;
      try {
        const response = await fetch("/api/stock", { cache: "no-store" });
        if (!response.ok) return;
        const payload: unknown = await response.json();
        if (
          typeof payload !== "object" || payload === null ||
          !("stocks" in payload) || !Array.isArray(payload.stocks)
        ) return;
        const stockByTeaId = new Map<
          number,
          { availableStock: number | null; variants: Map<number, number | null> }
        >();
        for (const entry of payload.stocks) {
          if (
            typeof entry === "object" && entry !== null &&
            "id" in entry && typeof entry.id === "number" &&
            "availableStock" in entry &&
            (typeof entry.availableStock === "number" || entry.availableStock === null)
          ) {
            const variants = new Map<number, number | null>();
            if ("gramVariants" in entry && Array.isArray(entry.gramVariants)) {
              for (const variant of entry.gramVariants) {
                if (
                  typeof variant === "object" &&
                  variant !== null &&
                  "weightGrams" in variant &&
                  typeof variant.weightGrams === "number" &&
                  "availableStock" in variant &&
                  (typeof variant.availableStock === "number" ||
                    variant.availableStock === null)
                ) {
                  variants.set(variant.weightGrams, variant.availableStock);
                }
              }
            }
            stockByTeaId.set(entry.id, {
              availableStock: entry.availableStock,
              variants,
            });
          }
        }
        if (!active) return;
        setCurrentTeas((current) => current.map((tea) =>
          stockByTeaId.has(tea.id)
            ? {
                ...tea,
                availableStock:
                  stockByTeaId.get(tea.id)?.availableStock ?? null,
                gramVariants: tea.gramVariants.map((variant) => ({
                  ...variant,
                  availableStock:
                    stockByTeaId.get(tea.id)?.variants.get(variant.weightGrams) ??
                    null,
                })),
              }
            : tea,
        ));
      } catch (error) {
        console.error("Не удалось обновить остатки товаров.", error);
      } finally {
        refreshing = false;
      }
    };
    const syncPolling = () => {
      if (interval !== undefined) {
        window.clearInterval(interval);
        interval = undefined;
      }
      if (document.hidden) return;
      void refreshStock();
      interval = window.setInterval(() => void refreshStock(), 10_000);
    };
    syncPolling();
    document.addEventListener("visibilitychange", syncPolling);
    return () => {
      active = false;
      if (interval !== undefined) window.clearInterval(interval);
      document.removeEventListener("visibilitychange", syncPolling);
    };
  }, []);
  const cartSnapshot = useSyncExternalStore(
    subscribeToCart,
    getCartSnapshot,
    () => "[]",
  );
  const cart = useMemo(() => parseCart(cartSnapshot, currentTeas), [cartSnapshot, currentTeas]);
  const types = useMemo(
    () => ["all", ...new Set(currentTeas.map((tea) => tea.type))],
    [currentTeas],
  );
  const filteredTeas = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("ru");
    return currentTeas.filter((tea) => {
      const matchesType = activeType === "all" || tea.type === activeType;
      const matchesSearch =
        !query ||
        `${tea.name} ${tea.shortDesc} ${tea.type}`
          .toLocaleLowerCase("ru")
          .includes(query);
      return matchesType && matchesSearch;
    });
  }, [activeType, search, currentTeas]);
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const linkedTeas = currentTeas.filter(
    (tea) =>
      tea.moyskladAssortmentId ||
      tea.gramVariants.some((variant) => variant.moyskladAssortmentId),
  );
  const hasFreshStockData = linkedTeas.some((tea) =>
    tea.sellByWeight
      ? tea.gramVariants.some(
          (variant) => typeof variant.availableStock === "number",
        )
      : typeof tea.availableStock === "number",
  );
  const stockUnavailable = linkedTeas.length > 0 && !hasFreshStockData;

  useEffect(() => {
    if (!cartOpen && (!selectedTea || teaClosing)) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && cartOpen) setCartOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [cartOpen, selectedTea, teaClosing]);

  const changeQuantity = useCallback((
    tea: Tea,
    difference: number,
    weightGrams?: number,
  ) => {
    updateCart(currentTeas, (current) => {
      const variant = tea.gramVariants.find(
        (item) => item.weightGrams === weightGrams,
      );
      if (tea.sellByWeight && !variant) return current;
      const existing = current.find(
        (item) =>
          item.id === tea.id && item.weightGrams === weightGrams,
      );
      if (!existing && difference < 1) return current;
      const availableStock = tea.sellByWeight
        ? variant?.availableStock
        : tea.availableStock;
      const maximumQuantity =
        availableStock === null || availableStock === undefined
          ? 0
          : Math.max(0, Math.floor(availableStock));
      const quantity = (existing?.quantity ?? 0) + difference;
      if (quantity > maximumQuantity) return current;
      if (quantity <= 0) {
        return current.filter(
          (item) =>
            item.id !== tea.id || item.weightGrams !== weightGrams,
        );
      }

      if (!existing) {
        return [
          ...current,
          { id: tea.id, quantity, ...(weightGrams ? { weightGrams } : {}) },
        ];
      }
      return current.map((item) =>
        item.id === tea.id && item.weightGrams === weightGrams
          ? { ...item, quantity }
          : item,
      );
    });
  }, [currentTeas]);

  function openTea(tea: Tea, preferredWeight?: number) {
    setSelectedTea(tea);
    setSelectedWeight(
      tea.sellByWeight
        ? tea.gramVariants.find(
            (variant) => variant.weightGrams === preferredWeight,
          )?.weightGrams ?? tea.gramVariants.find(
            (variant) =>
              typeof variant.availableStock === "number" &&
              variant.availableStock > 0,
          )?.weightGrams ?? tea.gramVariants[0]?.weightGrams ?? null
        : null,
    );
    setTeaClosing(false);
    setActiveSlide(0);
    setCartOpen(false);
  }

  return (
    <>
      <Header cartCount={cartCount} onOpenCart={() => setCartOpen(true)} />
      <main>
        {stockUnavailable && (
          <p className="cart-stock-warning" role="status">
            Не удалось загрузить остатки из МойСклад. Добавление товаров и оформление заказа временно недоступны.
          </p>
        )}
        <SearchFilters
          search={search}
          types={types}
          activeType={activeType}
          onSearch={setSearch}
          onSelectType={setActiveType}
        />
        {filteredTeas.length > 0 ? (
          <div className="catalog">
            {filteredTeas.map((tea, index) => (
              <TeaCard
                tea={tea}
                priority={index === 0}
                animationDelay={`${Math.min(index, 9) * 45}ms`}
                quantity={
                  cart
                    .filter((item) => item.id === tea.id)
                    .reduce((sum, item) => sum + item.quantity, 0)
                }
                onOpen={openTea}
                onAdd={(item) => changeQuantity(item, 1)}
                onDecrease={(item) => changeQuantity(item, -1)}
                onIncrease={(item) => changeQuantity(item, 1)}
                key={tea.id}
              />
            ))}
          </div>
        ) : (
          <div className="catalog-empty">
            <h3>Ничего не найдено</h3>
            <p>Попробуйте изменить запрос или выбрать другой вид чая.</p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setActiveType("all");
              }}
            >
              Показать всю коллекцию
            </button>
          </div>
        )}
      </main>
      <Footer />
      <TeaModal
        tea={selectedTea ? currentTeas.find((item) => item.id === selectedTea.id) ?? selectedTea : null}
        slide={activeSlide}
        quantity={
          cart.find(
            (item) =>
              item.id === selectedTea?.id &&
              item.weightGrams === selectedWeight,
          )?.quantity ?? 0
        }
        selectedWeight={selectedWeight}
        onWeightChange={setSelectedWeight}
        onSlideChange={setActiveSlide}
        onCloseStart={() => setTeaClosing(true)}
        onClose={() => {
          setSelectedTea(null);
          setTeaClosing(false);
        }}
        onAdd={(tea, weight) => changeQuantity(tea, 1, weight)}
        onDecrease={(tea, weight) => changeQuantity(tea, -1, weight)}
        onIncrease={(tea, weight) => changeQuantity(tea, 1, weight)}
      />
      <CartModal
        open={cartOpen}
        cart={cart}
        teas={currentTeas}
        autoCancelHours={autoCancelHours}
        onClose={() => setCartOpen(false)}
        onOpenTea={openTea}
        onQuantityChange={(id, quantity, weightGrams) => {
            const tea = currentTeas.find((item) => item.id === id);
            if (!tea) return;
            const variant = tea.gramVariants.find(
              (item) => item.weightGrams === weightGrams,
            );
            if (tea.sellByWeight && !variant) return;
            const availableStock = tea.sellByWeight
              ? variant?.availableStock
              : tea.availableStock;
            const maximumQuantity =
              availableStock === null || availableStock === undefined
                ? 0
                : Math.max(0, Math.floor(availableStock));
            updateCart(currentTeas, (current) => {
              const existing = current.find(
                (item) => item.id === id && item.weightGrams === weightGrams,
              );
              if (quantity <= 0) {
                return current.filter(
                  (item) => item.id !== id || item.weightGrams !== weightGrams,
                );
              }
              if (
                quantity > maximumQuantity &&
                quantity >= (existing?.quantity ?? 0)
              ) {
                return current;
              }
              const alreadyExists = current.some(
                (item) => item.id === id && item.weightGrams === weightGrams,
              );
              return alreadyExists
                ? current.map((item) =>
                    item.id === id && item.weightGrams === weightGrams
                      ? { ...item, quantity }
                      : item,
                  )
                : [
                    ...current,
                    { id, quantity, ...(weightGrams ? { weightGrams } : {}) },
                  ];
            });
          }}
        onOrderCreated={() => updateCart(currentTeas, () => [])}
        />
    </>
  );
}
