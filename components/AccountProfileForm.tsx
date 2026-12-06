"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  formatRussianPhoneInput,
  normalizeRussianPhone,
} from "@/lib/phone";
import {
  LEGAL_DOCUMENTS_VERSION,
  PERSONAL_DATA_CONSENT_VERSION,
} from "@/lib/legal-consent";

type AccountProfileFormProps = {
  name: string;
  phoneNumber: string;
  publicId: string;
  legalDocsVersion: string | null;
  personalDataConsentVersion: string | null;
};

type ProfileResponse = {
  name: string | null;
  phoneNumber: string | null;
  legalDocsVersion: string | null;
  personalDataConsentVersion: string | null;
  error?: string;
};

export default function AccountProfileForm({
  name: initialName,
  phoneNumber: initialPhoneNumber,
  publicId,
  legalDocsVersion: initialLegalDocsVersion,
  personalDataConsentVersion: initialConsentVersion,
}: AccountProfileFormProps) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [phoneNumber, setPhoneNumber] = useState(
    formatRussianPhoneInput(initialPhoneNumber),
  );
  const [legalDocsAccepted, setLegalDocsAccepted] = useState(
    initialLegalDocsVersion === LEGAL_DOCUMENTS_VERSION,
  );
  const [consentedToPersonalData, setConsentedToPersonalData] = useState(
    initialConsentVersion === PERSONAL_DATA_CONSENT_VERSION,
  );
  const [hasCurrentLegalAcceptance, setHasCurrentLegalAcceptance] = useState(
    initialLegalDocsVersion === LEGAL_DOCUMENTS_VERSION &&
      initialConsentVersion === PERSONAL_DATA_CONSENT_VERSION,
  );
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const requiresLegalAcceptance =
    Boolean(normalizeRussianPhone(phoneNumber)) &&
    !hasCurrentLegalAcceptance;

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      requiresLegalAcceptance &&
      (!legalDocsAccepted || !consentedToPersonalData)
    ) {
      setMessage("Подтвердите ознакомление с документами и согласие на обработку данных.");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phoneNumber,
          legalDocsAcknowledged: legalDocsAccepted,
          consentedToPersonalData,
        }),
      });
      const result = (await response.json()) as ProfileResponse;
      if (!response.ok) {
        setMessage(result.error ?? "Не удалось сохранить профиль.");
        return;
      }

      setName(result.name ?? "");
      setPhoneNumber(formatRussianPhoneInput(result.phoneNumber ?? ""));
      setLegalDocsAccepted(
        result.legalDocsVersion === LEGAL_DOCUMENTS_VERSION,
      );
      setConsentedToPersonalData(
        result.personalDataConsentVersion === PERSONAL_DATA_CONSENT_VERSION,
      );
      setHasCurrentLegalAcceptance(
        result.legalDocsVersion === LEGAL_DOCUMENTS_VERSION &&
          result.personalDataConsentVersion === PERSONAL_DATA_CONSENT_VERSION,
      );
      setMessage("Профиль сохранён.");
      router.refresh();
    } catch (error) {
      console.error("Не удалось отправить изменения профиля.", error);
      setMessage("Не удалось связаться с сервером. Попробуйте ещё раз.");
    } finally {
      setSaving(false);
    }
  }

  async function copyPublicId() {
    try {
      await navigator.clipboard.writeText(publicId);
      setMessage("UUID скопирован.");
    } catch (error) {
      console.error("Не удалось скопировать UUID.", error);
      setMessage("Не удалось скопировать UUID. Выделите его вручную.");
    }
  }

  return (
    <>
      <form className="account-form" onSubmit={saveProfile}>
        <label>
          Имя
          <input
            autoComplete="name"
            maxLength={120}
            name="name"
            onChange={(event) => setName(event.target.value)}
            value={name}
          />
        </label>
        <label>
          Номер телефона
          <input
            autoComplete="tel"
            inputMode="tel"
            maxLength={18}
            name="phoneNumber"
            onChange={(event) =>
              setPhoneNumber(formatRussianPhoneInput(event.target.value))
            }
            onBlur={() => {
              const normalized = normalizeRussianPhone(phoneNumber);
              if (normalized) {
                setPhoneNumber(formatRussianPhoneInput(normalized));
              }
            }}
            placeholder="+7 999 123-45-67"
            type="tel"
            value={phoneNumber}
          />
          <span className="account-field-hint">
            Введите российский номер с +7, 8 или без кода страны. Мы приведём
            его к формату +7 (999) 123-45-67. Telegram не передаёт номер
            автоматически.
          </span>
        </label>
        {requiresLegalAcceptance && (
          <fieldset className="profile-legal-consent">
            <legend>Подтверждение перед сохранением телефона</legend>
            <label className="profile-legal-check">
              <input
                type="checkbox"
                checked={legalDocsAccepted}
                onChange={(event) =>
                  setLegalDocsAccepted(event.target.checked)
                }
                required
              />
              <span>
                Я ознакомлен(а) с{" "}
                <Link href="/terms">публичной офертой и условиями продажи</Link> и{" "}
                <Link href="/privacy">политикой обработки персональных данных</Link>.
              </span>
            </label>
            <label className="profile-legal-check">
              <input
                type="checkbox"
                checked={consentedToPersonalData}
                onChange={(event) =>
                  setConsentedToPersonalData(event.target.checked)
                }
                required
              />
              <span>
                Даю отдельное согласие на обработку персональных данных для
                работы аккаунта, связи и оформления заказа.{" "}
                <Link href="/personal-data-consent">
                  Текст согласия
                </Link>
              </span>
            </label>
            <p>
              Для сохранения номера нужно отметить оба пункта. Версия документов
              и время подтверждения будут сохранены в аккаунте.
            </p>
          </fieldset>
        )}
        <div className="account-uuid">
          <span>Ваш UUID</span>
          <code>{publicId}</code>
          <button type="button" onClick={copyPublicId}>
            Скопировать
          </button>
        </div>
        <button
          className="account-save"
          type="submit"
          disabled={
            saving ||
            (requiresLegalAcceptance &&
              (!legalDocsAccepted || !consentedToPersonalData))
          }
        >
          {saving ? "Сохраняем…" : "Сохранить профиль"}
        </button>
        {message && (
          <p className="account-form-message" role="status">
            {message}
          </p>
        )}
      </form>
    </>
  );
}
