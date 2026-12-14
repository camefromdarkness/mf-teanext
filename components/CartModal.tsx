"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Tea } from "@/data/teas";
import type { CartLine } from "@/components/types";
import {
  discountedPrice,
  formatPrice,
  getTeaImages,
  originalPrice,
} from "@/components/TeaCard";
import {
  getStockUnitsPerTea,
  getTeaStockPool,
  getTeaStockUsageByPool,
  getTeaWeightOptions,
  type TeaStockUsage,
} from "@/lib/tea-pricing";
import {
  LEGAL_DOCUMENTS_VERSION,
  PERSONAL_DATA_CONSENT_VERSION,
} from "@/lib/legal-consent";
import { normalizeRussianPhone } from "@/lib/phone";
import { buildOrderMessage } from "@/lib/order-message";
import VkOrderActions from "@/components/VkOrderActions";

type CartModalProps = {
  open: boolean;
  cart: CartLine[];
  teas: Tea[];
  onClose: () => void;
  onOpenTea: (tea: Tea, weightGrams?: number) => void;
  onQuantityChange: (id: number, quantity: number, weightGrams?: number) => void;
  onOrderCreated: () => void;
  autoCancelHours: number;
};

type CheckoutProfile = {
  name: string | null;
  phoneNumber: string | null;
  legalDocsVersion: string | null;
  personalDataConsentVersion: string | null;
};

const FREE_SHIPPING_THRESHOLD = 5000;

function pluralize(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "товар";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "товара";
  return "товаров";
}

export default function CartModal({
  open,
  cart,
  teas,
  onClose,
  onOpenTea,
  onQuantityChange,
  onOrderCreated,
  autoCancelHours,
}: CartModalProps) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [profile, setProfile] = useState<CheckoutProfile | null>(null);
  const [profileStatus, setProfileStatus] = useState<
    "idle" | "loading" | "ready" | "unauthenticated" | "error"
  >("idle");
  const [profileRetry, setProfileRetry] = useState(0);
  const [guestPhoneNumber, setGuestPhoneNumber] = useState("");
  const [guestOfferAccepted, setGuestOfferAccepted] = useState(false);
  const [guestDataConsentAccepted, setGuestDataConsentAccepted] = useState(false);
  const checkoutKey = useRef<string | null>(null);
  const [checkoutState, setCheckoutState] = useState<{
    message: string;
    href?: string;
    linkLabel?: string;
    success?: boolean;
    orderMessage?: string;
  } | null>(null);
  const lines = cart.flatMap((line) => {
    const tea = teas.find((item) => item.id === line.id);
    if (!tea) return [];
    const optionExists = getTeaWeightOptions(tea).some(
      (option) => option.weightGrams === line.weightGrams,
    );
    if (tea.sellByWeight && !optionExists) return [];
    return [{ ...line, tea }];
  });
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = lines.reduce(
    (sum, line) =>
      sum + discountedPrice(line.tea, line.weightGrams) * line.quantity,
    0,
  );
  const originalTotal = lines.reduce(
    (sum, line) =>
      sum + originalPrice(line.tea, line.weightGrams) * line.quantity,
    0,
  );
  const remainingForFreeShipping = Math.max(
    0,
    FREE_SHIPPING_THRESHOLD - total,
  );
  const hasFreeShipping = total >= FREE_SHIPPING_THRESHOLD;
  const hasDiscount = lines.some(
    (line) =>
      line.tea.discountPercent > 0 &&
      (!line.tea.sellByWeight ||
        line.weightGrams === line.tea.wholeWeightGrams),
  );
  const stockUsageByTea = new Map<number, TeaStockUsage>();
  for (const tea of teas) {
    const teaLines = lines.filter((line) => line.tea.id === tea.id);
    if (teaLines.length > 0) {
      stockUsageByTea.set(tea.id, getTeaStockUsageByPool(tea, teaLines));
    }
  }
  const hasUnavailableQuantity = lines.some(({ tea, weightGrams }) => {
    const pool = getTeaStockPool(tea, weightGrams);
    if (!pool) return true;
    const stock = pool === "loose" ? tea.looseStock : tea.availableStock;
    if (typeof stock !== "number") return true;
    return (stockUsageByTea.get(tea.id)?.[pool] ?? 0) > stock + 1e-8;
  });
  const hasCurrentLegalAcceptance =
    profile?.legalDocsVersion === LEGAL_DOCUMENTS_VERSION &&
    profile.personalDataConsentVersion === PERSONAL_DATA_CONSENT_VERSION;

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    fetch("/api/account/profile", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (response.status === 401) {
          setProfile(null);
          setProfileStatus("unauthenticated");
          return;
        }
        if (!response.ok) {
          throw new Error("Не удалось загрузить контактные данные.");
        }
        const result: unknown = await response.json();
        if (
          typeof result !== "object" ||
          result === null ||
          !("name" in result) ||
          !(typeof result.name === "string" || result.name === null) ||
          !("phoneNumber" in result) ||
          !(typeof result.phoneNumber === "string" || result.phoneNumber === null) ||
          !("legalDocsVersion" in result) ||
          !(typeof result.legalDocsVersion === "string" || result.legalDocsVersion === null) ||
          !("personalDataConsentVersion" in result) ||
          !(
            typeof result.personalDataConsentVersion === "string" ||
            result.personalDataConsentVersion === null
          )
        ) {
          throw new Error("Сервер вернул некорректные данные профиля.");
        }
        setProfile({
          name: result.name,
          phoneNumber: result.phoneNumber,
          legalDocsVersion: result.legalDocsVersion,
          personalDataConsentVersion: result.personalDataConsentVersion,
        });
        setProfileStatus("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error("Не удалось загрузить телефон для оформления заказа.", error);
        setProfileStatus("error");
      });

    return () => controller.abort();
  }, [open, profileRetry]);

  useEffect(() => {
    checkoutKey.current = null;
  }, [cart]);

  function close() {
    setCheckoutState(null);
    onClose();
  }

  async function checkout() {
    const isGuest = profileStatus === "unauthenticated";
    const hasGuestDetails =
      Boolean(normalizeRussianPhone(guestPhoneNumber)) &&
      guestOfferAccepted &&
      guestDataConsentAccepted;
    const hasAccountDetails =
      Boolean(profile?.phoneNumber) && hasCurrentLegalAcceptance;
    if (
      !lines.length ||
      (isGuest ? !hasGuestDetails : profileStatus !== "ready" || !hasAccountDetails)
    ) return;
    setSubmitting(true);
    setCheckoutState(null);
    try {
      checkoutKey.current ??= crypto.randomUUID();
      let response: Response | null = null;
      let result: unknown;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        response = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            checkoutKey: checkoutKey.current,
            items: lines.map(({ tea, quantity, weightGrams }) => ({
              id: tea.id,
              quantity,
              ...(tea.sellByWeight ? { weightGrams } : {}),
            })),
            ...(isGuest
              ? {
                  phoneNumber: guestPhoneNumber,
                  legalDocsAcknowledged: guestOfferAccepted,
                  consentedToPersonalData: guestDataConsentAccepted,
                }
              : {}),
          }),
        });
        result = await response.json();
        const code =
          typeof result === "object" &&
          result !== null &&
          "code" in result &&
          typeof result.code === "string"
            ? result.code
            : "";
        if (response.status !== 503 || code !== "CHECKOUT_BUSY" || attempt === 2) {
          break;
        }

        const retryAfter = response.headers.get("Retry-After");
        const retryAfterSeconds = retryAfter ? Number(retryAfter) : Number.NaN;
        const waitMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
          ? Math.min(5, retryAfterSeconds) * 1000
          : 2000;
        await new Promise((resolve) => window.setTimeout(resolve, waitMs));
      }
      if (!response) throw new Error("Сервер не вернул ответ при оформлении заказа.");
      if (!response.ok) {
        const errorMessage =
          typeof result === "object" &&
          result !== null &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : "Не удалось создать заказ.";
        const code =
          typeof result === "object" &&
          result !== null &&
          "code" in result &&
          typeof result.code === "string"
            ? result.code
            : "";
        if (code === "STOCK_CHANGED") router.refresh();
        setCheckoutState({
          message: errorMessage,
          ...(code === "AUTH_REQUIRED"
            ? {
                href: "/auth/signin?callbackUrl=%2F",
                linkLabel: "Войти в аккаунт",
              }
            : code === "PROFILE_REQUIRED"
              ? { href: "/account", linkLabel: "Добавить телефон в профиле" }
              : code === "LEGAL_ACCEPTANCE_REQUIRED"
                && profileStatus === "ready"
                ? {
                    href: "/account",
                    linkLabel: "Подтвердить согласия в профиле",
                  }
              : {}),
        });
        return;
      }

      if (
        typeof result !== "object" ||
        result === null ||
        !("orderId" in result) ||
        typeof result.orderId !== "string" ||
        !("name" in result) ||
        !(typeof result.name === "string" || result.name === null) ||
        !("phoneNumber" in result) ||
        typeof result.phoneNumber !== "string" ||
        !("total" in result) ||
        typeof result.total !== "number" ||
        !("items" in result) ||
        !Array.isArray(result.items)
      ) {
        throw new Error("Сервер вернул некорректные данные заказа.");
      }

      const orderItems = result.items.map((item) => {
        if (
          typeof item !== "object" ||
          item === null ||
          !("name" in item) ||
          typeof item.name !== "string" ||
          !("quantity" in item) ||
          typeof item.quantity !== "number" ||
          !("unitPrice" in item) ||
          typeof item.unitPrice !== "number" ||
          !("unit" in item) ||
          typeof item.unit !== "string"
        ) {
          throw new Error("Сервер вернул некорректный состав заказа.");
        }
        return {
          teaName: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          teaUnit: item.unit,
        };
      });
      const orderMessage = buildOrderMessage({
        id: result.orderId,
        contactName: result.name,
        phoneNumber: result.phoneNumber,
        total: result.total,
        items: orderItems,
      });
      checkoutKey.current = null;
      setCheckoutState({
        message: `Заказ WEB-${result.orderId.slice(-8).toUpperCase()} создан. Нажмите кнопку ниже, чтобы скопировать состав и открыть диалог VK. В диалоге вставьте текст и отправьте его.`,
        success: true,
        orderMessage,
      });
      onOrderCreated();
    } catch (error) {
      console.error("Не удалось оформить заказ.", error);
      setCheckoutState({
        message: "Не удалось оформить заказ. Проверьте соединение и попробуйте ещё раз.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={`cart-modal-overlay${open ? " active" : ""}`}
      aria-hidden={!open}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        className="cart-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
      >
        <button
          type="button"
          className="cart-modal-close"
          aria-label="Закрыть корзину"
          onClick={close}
          tabIndex={open ? 0 : -1}
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
        <div className="cart-header">
          <h2 id="cart-title">Корзина</h2>
          <div className="cart-header-subtitle">
            {itemCount} {pluralize(itemCount)}
          </div>
        </div>
        <div className="cart-items-list">
          {lines.length === 0 ? (
            <div className="cart-empty">
              <div className="cart-empty-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M6.5 8.5h11l-1.1 8.2a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8L6.5 8.5Z" />
                  <path d="M8.5 8.5a3.5 3.5 0 0 1 7 0" />
                </svg>
              </div>
              <div className="cart-empty-title">Корзина пуста</div>
              <div className="cart-empty-subtitle">
                Откройте каталог и добавьте чай
              </div>
            </div>
          ) : (
            lines.map(({ tea, quantity, weightGrams }) => {
              const pool = getTeaStockPool(tea, weightGrams);
              const poolStock = pool === "loose" ? tea.looseStock : tea.availableStock;
              const canIncrease =
                pool !== null &&
                typeof poolStock === "number" &&
                poolStock -
                  (stockUsageByTea.get(tea.id)?.[pool] ?? 0) +
                  1e-8 >=
                  getStockUnitsPerTea(tea, weightGrams);
              return (
              <div className="cart-item" key={`${tea.id}:${weightGrams ?? "unit"}`}>
                <div className="cart-item-image">
                  <Image
                    src={getTeaImages(tea)[0]}
                    alt=""
                    fill
                    sizes="70px"
                  />
                </div>
                <div className="cart-item-info">
                  <button
                    type="button"
                    className="cart-item-name cart-item-link"
                    onClick={() => onOpenTea(tea, weightGrams)}
                  >
                    {tea.name}
                    {tea.sellByWeight ? ` — ${weightGrams} г` : ""}
                  </button>
                  <div className="cart-item-price-row">
                    {tea.discountPercent > 0 &&
                      (!tea.sellByWeight ||
                        weightGrams === tea.wholeWeightGrams) && (
                      <span className="cart-item-price sale-original-price">
                        {formatPrice(originalPrice(tea, weightGrams) * quantity)} ₽
                      </span>
                    )}
                    <span className="cart-item-sale-price">
                      {formatPrice(discountedPrice(tea, weightGrams) * quantity)} ₽
                    </span>
                  </div>
                </div>
                <div className="cart-item-controls">
                  <button
                    type="button"
                    className="cart-qty-btn"
                    aria-label={`Уменьшить количество «${tea.name}»${weightGrams ? `, ${weightGrams} г` : ""}`}
                    onClick={() => onQuantityChange(tea.id, quantity - 1, weightGrams)}
                  >
                    −
                  </button>
                  <span className="cart-qty-display">{quantity}</span>
                  <button
                    type="button"
                    className="cart-qty-btn"
                    aria-label={`Увеличить количество «${tea.name}»`}
                    disabled={!canIncrease}
                    onClick={() => onQuantityChange(tea.id, quantity + 1, weightGrams)}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    className="cart-item-remove"
                    aria-label={`Удалить «${tea.name}»${weightGrams ? `, ${weightGrams} г` : ""} из корзины`}
                    onClick={() => onQuantityChange(tea.id, 0, weightGrams)}
                  >
                    ×
                  </button>
                </div>
              </div>
              );
            })
          )}
        </div>
        <div className="cart-footer">
          {(profileStatus === "idle" || profileStatus === "loading") && (
            <p className="cart-profile-message" role="status">
              Загружаем контактные данные…
            </p>
          )}
          {profileStatus === "unauthenticated" && (
            <div className="cart-profile-message">
              <p>Можно оформить заказ без регистрации — укажите номер телефона.</p>
              <Link href="/auth/signin?callbackUrl=%2F">Или войдите через VK ID</Link>
            </div>
          )}
          {profileStatus === "error" && (
            <div className="cart-profile-message" role="alert">
              <p>Не удалось загрузить данные профиля.</p>
              <button
                type="button"
                className="admin-secondary-button"
                onClick={() => {
                  setProfileStatus("loading");
                  setProfileRetry((attempt) => attempt + 1);
                }}
              >
                Повторить
              </button>
            </div>
          )}
          {profileStatus === "ready" && profile && (
            <div className="cart-profile-fields">
              {profile.phoneNumber ? (
                <>
                  <label>
                    Телефон для заказа
                    <input
                      type="tel"
                      autoComplete="tel"
                      value={profile.phoneNumber}
                      readOnly
                    />
                  </label>
                  {!hasCurrentLegalAcceptance && (
                    <p className="cart-profile-message" role="alert">
                      Для оформления заказа подтвердите ознакомление с
                      документами и согласие на обработку данных в профиле.{" "}
                      <Link href="/account">
                        Открыть профиль и подтвердить
                      </Link>
                    </p>
                  )}
                </>
              ) : (
                <p>
                  Добавьте номер телефона в личном кабинете для оформления
                  заказа.{" "}
                  <Link href="/account">Перейти в личный кабинет</Link>
                </p>
              )}
            </div>
          )}
          {profileStatus === "unauthenticated" && (
            <div className="cart-profile-fields">
              <label>
                Телефон для связи
                <input
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  maxLength={24}
                  placeholder="+7 999 123-45-67"
                  required
                  value={guestPhoneNumber}
                  onChange={(event) => setGuestPhoneNumber(event.target.value)}
                />
              </label>
              <fieldset className="cart-legal-consent">
                <label className="cart-legal-check">
                  <input
                    type="checkbox"
                    required
                    checked={guestOfferAccepted}
                    onChange={(event) => setGuestOfferAccepted(event.target.checked)}
                  />
                  <span>
                    Принимаю условия{" "}
                    <Link href="/terms">публичной оферты</Link>.
                  </span>
                </label>
                <label className="cart-legal-check">
                  <input
                    type="checkbox"
                    required
                    checked={guestDataConsentAccepted}
                    onChange={(event) => setGuestDataConsentAccepted(event.target.checked)}
                  />
                  <span>
                    Даю согласие на обработку данных для оформления заказа.{" "}
                    <Link href="/personal-data-consent">Текст согласия</Link>
                  </span>
                </label>
              </fieldset>
            </div>
          )}
          {!checkoutState?.success && (
            <>
              <div className="cart-total">
                <span>Количество товаров</span>
                <span>{itemCount}</span>
              </div>
              <div className="cart-total-amount">
                <span className="label">Итого</span>
                {itemCount > 0 && hasDiscount && (
                  <span className="old-value sale-original-price">
                    {formatPrice(originalTotal)} ₽
                  </span>
                )}
                <span className="value sale-value">{formatPrice(total)} ₽</span>
              </div>
            </>
          )}
          {hasUnavailableQuantity && (
            <p className="cart-stock-warning" role="alert">
              Не удалось подтвердить количество одного или нескольких товаров.
              Уменьшите их количество или повторите попытку позже.
            </p>
          )}
          {!checkoutState?.success && (
            <p className={`cart-delivery-message${hasFreeShipping ? " free" : ""}`} role="status">
              {itemCount === 0
                ? "Доставка через Ozon бесплатно от 5 000 ₽."
                : hasFreeShipping
                  ? "Доставка через Ozon: бесплатно."
                  : <>
                      До бесплатной доставки через Ozon осталось{" "}
                      <strong>{formatPrice(remainingForFreeShipping)} ₽</strong>.
                    </>}
            </p>
          )}
          {!checkoutState?.success && (
            <button
              type="button"
              className="cart-checkout-btn"
              disabled={
                lines.length === 0 ||
                submitting ||
                hasUnavailableQuantity ||
                (profileStatus === "ready" &&
                  (!profile?.phoneNumber || !hasCurrentLegalAcceptance)) ||
                (profileStatus === "unauthenticated" &&
                  (!normalizeRussianPhone(guestPhoneNumber) ||
                    !guestOfferAccepted ||
                    !guestDataConsentAccepted)) ||
                (profileStatus !== "ready" &&
                  profileStatus !== "unauthenticated")
              }
              onClick={checkout}
            >
              {submitting ? "Оформляем…" : "Оформить заказ"}
            </button>
          )}
          {checkoutState && (
            <div className="cart-checkout-result" role="status">
              <p>{checkoutState.message}</p>
              {checkoutState.orderMessage ? (
                <VkOrderActions message={checkoutState.orderMessage} />
              ) : checkoutState.href &&
                (checkoutState.href.startsWith("https://") ? (
                  <a
                    href={checkoutState.href}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {checkoutState.linkLabel}
                  </a>
                ) : (
                  <Link href={checkoutState.href}>{checkoutState.linkLabel}</Link>
                ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
