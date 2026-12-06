import Image from "next/image";
import type { Tea } from "@/data/teas";
import {
  getStockUnitsPerTea,
  getTeaWeightOptions,
  getTeaOriginalPrice,
  getTeaPrice,
  type TeaStockUsage,
} from "@/lib/tea-pricing";

type TeaCardProps = {
  tea: Tea;
  quantity: number;
  priority?: boolean;
  animationDelay?: string;
  stockUsage: TeaStockUsage;
  onOpen: (tea: Tea) => void;
  onAdd: (tea: Tea) => void;
  onDecrease: (tea: Tea) => void;
  onIncrease: (tea: Tea) => void;
};

export function getTeaImages(tea: Tea) {
  const gallery = tea.images
    .filter((image) => image.showInGallery)
    .map((image) => image.url);
  const cover = tea.images.find((image) => image.isCover)?.url;
  return gallery.length
    ? gallery
    : cover
      ? [cover]
      : tea.images.slice(0, 1).map((image) => image.url);
}

export function originalPrice(tea: Tea, weightGrams?: number) {
  return getTeaOriginalPrice(tea, weightGrams);
}

export function discountedPrice(tea: Tea, weightGrams?: number) {
  return getTeaPrice(tea, weightGrams);
}

export function formatPrice(price: number | string) {
  return Number(price).toLocaleString("ru-RU");
}

export default function TeaCard({
  tea,
  quantity,
  priority = false,
  animationDelay,
  stockUsage,
  onOpen,
  onAdd,
  onDecrease,
  onIncrease,
}: TeaCardProps) {
  const availableStock = tea.availableStock;
  const looseStock = tea.looseStock;
  const hasStockData =
    typeof availableStock === "number" && Number.isFinite(availableStock);
  const maximumQuantity = hasStockData ? Math.max(0, Math.floor(availableStock)) : 0;
  const options = tea.sellByWeight ? getTeaWeightOptions(tea) : [];
  const isOptionAvailable = (weightGrams: number, isWholeCake: boolean) => {
    const poolStock = isWholeCake ? availableStock : looseStock;
    if (typeof poolStock !== "number" || !Number.isFinite(poolStock)) {
      return false;
    }
    const poolUsage = isWholeCake ? stockUsage.cake : stockUsage.loose;
    return (
      poolStock - poolUsage + 1e-8 >=
      getStockUnitsPerTea(tea, weightGrams)
    );
  };
  const hasAvailableOption = options.some((option) =>
    isOptionAvailable(option.weightGrams, option.isWholeCake),
  );
  const isOutOfStock = tea.sellByWeight
    ? hasStockData && !hasAvailableOption
    : hasStockData && maximumQuantity === 0;
  const quantityLimitReached = !hasStockData || quantity >= maximumQuantity;
  const displayOption = tea.sellByWeight
    ? [...options].sort((a, b) => a.price - b.price)[0]
    : undefined;
  const displayOriginalPrice = getTeaOriginalPrice(
    tea,
    displayOption?.weightGrams,
  );
  const displayPrice = getTeaPrice(tea, displayOption?.weightGrams);
  const displayHasDiscount =
    tea.discountPercent > 0 &&
    (!tea.sellByWeight || displayOption?.isWholeCake === true);

  return (
    <article
      className={`product-card${isOutOfStock ? " out-of-stock" : ""}`}
      onClick={() => onOpen(tea)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(tea);
        }
      }}
      tabIndex={0}
      aria-label={`Подробнее о чае: ${tea.name}`}
      style={{ animationDelay }}
    >
      <div className="image-wrapper">
        <Image
          src={
            tea.images.find((image) => image.isCover)?.url ??
            tea.images[0]?.url ??
            "/logo.png"
          }
          alt={tea.name}
          fill
          sizes="(max-width: 600px) 50vw, (max-width: 1000px) 33vw, 25vw"
          loading={priority ? "eager" : "lazy"}
        />
        {tea.discountPercent > 0 && (
          <span className="discount-badge">
            {tea.sellByWeight
              ? `−${tea.discountPercent}% на целый блин`
              : `−${tea.discountPercent}%`}
          </span>
        )}
        {isOutOfStock && (
          <span className="stock-status-badge">Нет в наличии</span>
        )}
      </div>
      <div className="product-info">
        <h3>{tea.name}</h3>
        <p className="short-desc">{tea.shortDesc}</p>
        <div className="product-bottom">
          <div className="price">
            {displayHasDiscount && (
              <span className="price-old sale-original-price">
                {tea.sellByWeight ? "от " : ""}
                {formatPrice(displayOriginalPrice)}
                <span className="unit">
                  {tea.sellByWeight
                    ? ` / ${displayOption?.weightGrams ?? ""} г`
                    : tea.unit}
                </span>
              </span>
            )}
            <span className="price-current">
              {tea.sellByWeight ? "от " : ""}
              {formatPrice(displayPrice)}
              <span className="unit">
                {tea.sellByWeight
                  ? ` / ${displayOption?.weightGrams ?? ""} г`
                  : tea.unit}
              </span>
            </span>
          </div>
          {tea.sellByWeight ? (
            <div className="weight-card-action" onClick={(event) => event.stopPropagation()}>
              <button
                type="button"
                className="quick-add-btn"
                aria-label={
                  isOutOfStock
                    ? `«${tea.name}» нет в наличии`
                    : `Открыть карточку «${tea.name}» и выбрать вес`
                }
                disabled={!hasAvailableOption}
                onClick={() => onOpen(tea)}
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6.5 8.5h11l-1.1 8.2a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8L6.5 8.5Z" />
                  <path d="M8.5 8.5a3.5 3.5 0 0 1 7 0" />
                  <path d="M12 11v4M10 13h4" />
                </svg>
              </button>
              {quantity > 0 && (
                <small>В корзине: {quantity} шт.</small>
              )}
            </div>
          ) : (
          <div
            className={`qty-control${quantity > 0 ? " in-cart" : ""}`}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="quick-add-btn"
              aria-label={
                isOutOfStock
                  ? `«${tea.name}» нет в наличии`
                  : `Добавить «${tea.name}» в корзину`
              }
              disabled={quantityLimitReached}
              onClick={() => onAdd(tea)}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6.5 8.5h11l-1.1 8.2a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8L6.5 8.5Z" />
                <path d="M8.5 8.5a3.5 3.5 0 0 1 7 0" />
                <path d="M12 11v4M10 13h4" />
              </svg>
            </button>
            <div className="quick-qty">
              <button
                type="button"
                className="quick-qty-btn quick-qty-minus"
                aria-label={`Уменьшить количество «${tea.name}»`}
                onClick={() => onDecrease(tea)}
              >
                −
              </button>
              <span className="quick-qty-value">{quantity}</span>
              <button
                type="button"
                className="quick-qty-btn quick-qty-plus"
                aria-label={`Увеличить количество «${tea.name}»`}
                disabled={quantityLimitReached}
                onClick={() => onIncrease(tea)}
              >
                +
              </button>
            </div>
          </div>
          )}
          </div>
        </div>
    </article>
  );
}
