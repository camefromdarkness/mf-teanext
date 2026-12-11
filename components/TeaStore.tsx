"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import CartModal from "@/components/CartModal";
import Header from "@/components/Header";
import SearchFilters from "@/components/SearchFilters";
import TeaCard from "@/components/TeaCard";
import TeaModal from "@/components/TeaModal";
import type { Tea } from "@/data/teas";
import type { SaleBannerSettings } from "@/data/sale-banner";
import type { CartLine } from "@/components/types";
import {
  emptyTeaStockUsage,
  getStockUnitsPerTea,
  isTeaWeightOptionAvailable,
  getTeaStockPool,
  getTeaStockUsageByPool,
  getTeaWeightOptions,
} from "@/lib/tea-pricing";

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

  const remainingStock = new Map<string, number>();
  const result: CartLine[] = [];
  for (const item of parsed) {
    if (
      typeof item !== "object" ||
      item === null ||
      !("id" in item) ||
      !("quantity" in item)
    ) {
      continue;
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
      continue;
    }

    const tea = teas.find((item) => item.id === id);
    const optionExists = tea?.sellByWeight &&
      getTeaWeightOptions(tea).some((option) => option.weightGrams === weightGrams);
    if (
      !tea ||
      (tea.sellByWeight && !optionExists) ||
      (!tea.sellByWeight && weightGrams !== undefined)
    ) {
      continue;
    }
    const pool = getTeaStockPool(tea, weightGrams);
    const poolStock = pool === "loose" ? tea.looseStock : tea.availableStock;
    const stockCost = getStockUnitsPerTea(tea, weightGrams);
    if (
      pool &&
      typeof poolStock === "number" &&
      Number.isFinite(poolStock) &&
      Number.isFinite(stockCost)
    ) {
      const stockKey = `${pool}:${id}`;
      const remaining =
        remainingStock.get(stockKey) ?? Math.max(0, poolStock);
      const cappedQuantity = Math.min(
        quantity,
        Math.floor((remaining + 1e-8) / stockCost),
      );
      if (cappedQuantity > 0) {
        remainingStock.set(stockKey, remaining - cappedQuantity * stockCost);
        result.push({
          id,
          quantity: cappedQuantity,
          ...(weightGrams ? { weightGrams } : {}),
        });
      } else {
        remainingStock.set(stockKey, remaining);
      }
      continue;
    }
    result.push({ id, quantity, ...(weightGrams ? { weightGrams } : {}) });
  }
  return result;
}

function getTeaCartStockUsage(tea: Tea, cart: CartLine[]) {
  return getTeaStockUsageByPool(
    tea,
    cart.filter((line) => line.id === tea.id),
  );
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
  saleBanner,
}: {
  teas: Tea[];
  autoCancelHours: number;
  saleBanner: SaleBannerSettings;
}) {
  const [currentTeas, setCurrentTeas] = useState(teas);
  const [search, setSearch] = useState("");
  const [activeType, setActiveType] = useState("all");
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [catalogPage, setCatalogPage] = useState(1);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedTea, setSelectedTea] = useState<Tea | null>(null);
  const [selectedWeight, setSelectedWeight] = useState<number | null>(null);
  const [teaClosing, setTeaClosing] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  useEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 768px)");
    const updateViewport = () => setIsMobileViewport(mobileQuery.matches);
    updateViewport();
    mobileQuery.addEventListener("change", updateViewport);
    return () => mobileQuery.removeEventListener("change", updateViewport);
  }, []);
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
          { availableStock: number | null; looseStock: number | null }
        >();
        for (const entry of payload.stocks) {
          if (
            typeof entry === "object" && entry !== null &&
            "id" in entry && typeof entry.id === "number" &&
            "availableStock" in entry &&
            (typeof entry.availableStock === "number" || entry.availableStock === null) &&
            "looseStock" in entry &&
            (typeof entry.looseStock === "number" || entry.looseStock === null)
          ) {
            stockByTeaId.set(entry.id, {
              availableStock: entry.availableStock,
              looseStock: entry.looseStock,
            });
          }
        }
        if (!active) return;
        setCurrentTeas((current) => current.map((tea) =>
          stockByTeaId.has(tea.id)
            ? {
                ...tea,
                ...stockByTeaId.get(tea.id),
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
  const pageSize = isMobileViewport ? 20 : 28;
  const pageCount = Math.max(1, Math.ceil(filteredTeas.length / pageSize));
  const currentCatalogPage = Math.min(catalogPage, pageCount);
  const visibleTeas = useMemo(
    () =>
      filteredTeas.slice(
        (currentCatalogPage - 1) * pageSize,
        currentCatalogPage * pageSize,
      ),
    [currentCatalogPage, filteredTeas, pageSize],
  );
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const linkedTeas = currentTeas.filter(
    (tea) => tea.moyskladAssortmentId,
  );
  const hasFreshStockData = linkedTeas.some((tea) =>
    typeof tea.availableStock === "number",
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
      if (
        tea.sellByWeight &&
        !getTeaWeightOptions(tea).some((option) => option.weightGrams === weightGrams)
      ) return current;
      const existing = current.find(
        (item) =>
          item.id === tea.id && item.weightGrams === weightGrams,
      );
      if (!existing && difference < 1) return current;
      const quantity = (existing?.quantity ?? 0) + difference;
      const pool = getTeaStockPool(tea, weightGrams);
      const poolStock = pool === "loose" ? tea.looseStock : tea.availableStock;
      const unitsPerItem = getStockUnitsPerTea(tea, weightGrams);
      const usage = getTeaCartStockUsage(tea, current);
      const usedWithoutExisting =
        (pool ? usage[pool] : 0) -
        (existing?.quantity ?? 0) * unitsPerItem;
      const requestedUsage = usedWithoutExisting + quantity * unitsPerItem;
      if (
        !pool ||
        typeof poolStock !== "number" ||
        requestedUsage > poolStock + 1e-8
      ) return current;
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
    const weightOptions = getTeaWeightOptions(tea);
    const stockUsage = getTeaCartStockUsage(tea, cart);
    setSelectedTea(tea);
    setSelectedWeight(
      tea.sellByWeight
        ? weightOptions.find(
            (option) => option.weightGrams === preferredWeight,
          )?.weightGrams ??
          weightOptions.find((option) =>
            isTeaWeightOptionAvailable(tea, option, stockUsage),
          )?.weightGrams ??
          null
        : null,
    );
    setTeaClosing(false);
    setActiveSlide(0);
    setCartOpen(false);
  }

  function navigateCatalogPage(page: number) {
    setCatalogPage(page);
    document.getElementById("catalog")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  return (
    <>
      <Header
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
        saleBanner={saleBanner}
      />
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
          onSearch={(value) => {
            setSearch(value);
            setCatalogPage(1);
          }}
          onSelectType={(value) => {
            setActiveType(value);
            setCatalogPage(1);
          }}
        />
        {filteredTeas.length > 0 ? (
          <div className="catalog" id="catalog">
            {visibleTeas.map((tea, index) => (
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
                stockUsage={getTeaCartStockUsage(tea, cart)}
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
        {pageCount > 1 && (
          <nav className="catalog-pagination" aria-label="Страницы каталога">
            <span aria-live="polite">
              Страница {currentCatalogPage} из {pageCount}
            </span>
            {Array.from({ length: pageCount }, (_, index) => {
              const page = index + 1;
              return (
                <button
                  type="button"
                  aria-label={`Страница ${page}`}
                  aria-current={
                    page === currentCatalogPage ? "page" : undefined
                  }
                  onClick={() => navigateCatalogPage(page)}
                  key={page}
                >
                  {page}
                </button>
              );
            })}
          </nav>
        )}
      </main>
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
        stockUsage={
          selectedTea
            ? getTeaCartStockUsage(selectedTea, cart)
            : emptyTeaStockUsage()
        }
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
          const existingQuantity =
            cart.find(
              (item) => item.id === id && item.weightGrams === weightGrams,
            )?.quantity ?? 0;
          changeQuantity(tea, quantity - existingQuantity, weightGrams);
        }}
        onOrderCreated={() => updateCart(currentTeas, () => [])}
        />
    </>
  );
}
