"use client";

import Image from "next/image";
import type { FormEvent, Dispatch, SetStateAction } from "react";
import type {
  AdminTea,
  Draft,
  GramVariantDraft,
  MediaImage,
  MoyskladProduct,
} from "@/components/admin/types";
import type { MoyskladPicker } from "@/components/admin/useAdminCatalog";

type Props = {
  teas: AdminTea[];
  selectedId: string;
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
  categories: string[];
  creatingCategory: boolean;
  setCreatingCategory: Dispatch<SetStateAction<boolean>>;
  detailsText: string;
  setDetailsText: Dispatch<SetStateAction<string>>;
  busy: boolean;
  canDeleteImages: boolean;
  canDeleteTea: boolean;
  mediaImages: MediaImage[];
  mediaOpen: boolean;
  cakePicker: MoyskladPicker;
  loosePicker: MoyskladPicker;
  saveTea: (event: FormEvent<HTMLFormElement>) => void;
  selectMoyskladItem: (
    product: MoyskladProduct,
    target: "cake" | "loose",
  ) => void;
  clearMoyskladItem: (target: "cake" | "loose") => void;
  openImageLibrary: () => void;
  uploadImage: (file: File) => void;
  addImageFromLibrary: (image: MediaImage) => void;
  deleteLibraryImage: (image: MediaImage) => void;
  requestDeleteTea: (tea: AdminTea) => void;
};

function MoyskladLinkField({
  idPrefix,
  label,
  hint,
  picker,
  linkedProductId,
  onSelect,
  onClear,
}: {
  idPrefix: string;
  label: string;
  hint: string;
  picker: MoyskladPicker;
  linkedProductId: string | null;
  onSelect: (product: MoyskladProduct) => void;
  onClear: () => void;
}) {
  return (
    <div className="admin-moysklad-link">
      <label>
        {label}
        <input
          value={picker.search}
          onChange={(event) => picker.onSearchChange(event.target.value)}
          placeholder="Название или код"
          role="combobox"
          aria-autocomplete="list"
          aria-describedby={`${idPrefix}-hint`}
          aria-controls={`${idPrefix}-results`}
          aria-expanded={picker.products.length > 0}
          autoComplete="off"
        />
      </label>
      <p id={`${idPrefix}-hint`}>{hint}</p>
      {picker.searchBusy && <p role="status">Ищем в МойСклад…</p>}
      {picker.searchError && (
        <p className="admin-error" role="alert">
          {picker.searchError}
        </p>
      )}
      {picker.selectedProduct ? (
        <p>
          Связано: {picker.selectedProduct.name}
          {picker.selectedProduct.code
            ? ` · артикул ${picker.selectedProduct.code}`
            : ""}
        </p>
      ) : linkedProductId ? (
        <p>Связанный товар ID: {linkedProductId}</p>
      ) : (
        <p>
          Не выбрано. Без связи с товаром нельзя проверить остаток или
          оформить заказ.
        </p>
      )}
      {linkedProductId && (
        <button
          type="button"
          className="admin-secondary-button"
          onClick={onClear}
        >
          Убрать связь
        </button>
      )}
      {picker.products.length > 0 && (
        <div
          className="admin-moysklad-results"
          id={`${idPrefix}-results`}
          role="listbox"
          aria-label="Товары МойСклад"
        >
          {picker.products.map((product) => (
            <button
              type="button"
              className="admin-secondary-button"
              key={product.id}
              role="option"
              aria-selected={linkedProductId === product.id}
              onClick={() => onSelect(product)}
            >
              <span>{product.name}</span>
              <small>
                {product.code ? `Артикул: ${product.code}` : "Без артикула"}
              </small>
            </button>
          ))}
        </div>
      )}
      {!picker.searchBusy &&
        picker.search.trim().length >= 2 &&
        !picker.searchError &&
        picker.products.length === 0 && (
          <p role="status">Подходящих товаров не найдено.</p>
        )}
    </div>
  );
}

export default function AdminTeaEditor({
  teas,
  selectedId,
  draft,
  setDraft,
  categories,
  creatingCategory,
  setCreatingCategory,
  detailsText,
  setDetailsText,
  busy,
  canDeleteImages,
  canDeleteTea,
  mediaImages,
  mediaOpen,
  cakePicker,
  loosePicker,
  saveTea,
  selectMoyskladItem,
  clearMoyskladItem,
  openImageLibrary,
  uploadImage,
  addImageFromLibrary,
  deleteLibraryImage,
  requestDeleteTea,
}: Props) {
  const editing = selectedId !== "";
  const hasGramVariants = draft.sellByWeight;
  const canSaveMoyskladLinks =
    Boolean(draft.moyskladAssortmentId) &&
    (!hasGramVariants ||
      (Boolean(draft.looseAssortmentId) &&
        /^\d+$/.test(draft.wholeWeightGrams) &&
        Number(draft.wholeWeightGrams) > 0 &&
        draft.gramVariants.length > 0 &&
        draft.gramVariants.every(
        (variant) =>
          /^\d+$/.test(variant.weightGrams) &&
          Number(variant.weightGrams) > 0 &&
          /^\d+$/.test(variant.price) &&
          Number(variant.price) > 0 &&
          Number(variant.weightGrams) < Number(draft.wholeWeightGrams),
      )));

  return (
    <form className="admin-editor" onSubmit={saveTea}>
      <h2>{editing ? "Редактировать чай" : "Новый чай"}</h2>
      <div className="admin-fields-grid">
        <label>
          Категория
          <select
            value={creatingCategory ? "__new__" : draft.type}
            onChange={(event) => {
              if (event.target.value === "__new__") {
                setCreatingCategory(true);
                setDraft((current) => ({ ...current, type: "" }));
                return;
              }
              setCreatingCategory(false);
              setDraft((current) => ({ ...current, type: event.target.value }));
            }}
            required
          >
            <option value="" disabled>
              Выберите категорию
            </option>
            {categories.map((category) => (
              <option value={category} key={category}>
                {category}
              </option>
            ))}
            <option value="__new__">+ Создать категорию</option>
          </select>
          {creatingCategory && (
            <input
              autoFocus
              maxLength={100}
              placeholder="Название новой категории"
              value={draft.type}
              onChange={(event) =>
                setDraft((current) => ({ ...current, type: event.target.value }))
              }
              required
            />
          )}
        </label>
        <label>
          {hasGramVariants ? "Цена целого блина до скидки, ₽" : "Цена, ₽"}
          <input
            type="number"
            min="1"
            step="1"
            value={draft.price}
            onChange={(event) =>
              setDraft((current) => ({ ...current, price: event.target.value }))
            }
            required
          />
        </label>
        <label>
          {hasGramVariants ? "Скидка на целый блин, %" : "Скидка, %"}
          <input
            type="number"
            min="0"
            max="100"
            step="1"
            value={draft.discountPercent}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                discountPercent: event.target.value,
              }))
            }
            required
          />
        </label>
      </div>
      <label>
        Название
        <input
          value={draft.name}
          onChange={(event) =>
            setDraft((current) => ({ ...current, name: event.target.value }))
          }
          required
        />
      </label>
      <label>
        Короткое описание
        <input
          value={draft.shortDesc}
          onChange={(event) =>
            setDraft((current) => ({ ...current, shortDesc: event.target.value }))
          }
          required
        />
      </label>
      <label className="admin-weight-toggle">
        <input
          type="checkbox"
          checked={draft.sellByWeight}
          disabled={busy || (draft.sellByWeight && draft.gramVariants.length > 0)}
          onChange={(event) => {
            const enabled = event.target.checked;
            setDraft((current) => ({
              ...current,
              sellByWeight: enabled,
              wholeWeightGrams: enabled
                ? current.wholeWeightGrams || "100"
                : "",
              gramVariants: enabled ? current.gramVariants : [],
            }));
          }}
        />
        <span className="admin-weight-toggle-copy">
          <strong>Продажа целым блином и порциями</strong>
          <small id="weight-sale-help">
            Включите, чтобы настроить вес целого блина и варианты фасовок ниже.
          </small>
        </span>
      </label>
      {draft.sellByWeight && draft.gramVariants.length > 0 && (
        <p className="admin-image-hint">
          Чтобы вернуться к продаже обычной позиции, сначала удалите все фасовки.
        </p>
      )}
      {!hasGramVariants && (
        <label>
          Единица продажи
          <input
            value={draft.unit}
            onChange={(event) =>
              setDraft((current) => ({ ...current, unit: event.target.value }))
            }
            required
          />
        </label>
      )}
      <MoyskladLinkField
        idPrefix="moysklad-cake"
        label={
          hasGramVariants
            ? "Позиция целого блина в МойСклад (учёт в штуках)"
            : "Позиция в МойСклад"
        }
        hint={
          hasGramVariants
            ? "Свяжите позицию целого блина: 1 шт в МойСклад означает один целый блин указанного веса. Остаток развесного чая ведётся отдельно."
            : "Начните вводить название или код — покажу подходящие товары."
        }
        picker={cakePicker}
        linkedProductId={draft.moyskladAssortmentId}
        onSelect={(product) => selectMoyskladItem(product, "cake")}
        onClear={() => clearMoyskladItem("cake")}
      />
      {hasGramVariants && (
        <MoyskladLinkField
          idPrefix="moysklad-loose"
          label="Позиция развесного чая в МойСклад (учёт в граммах)"
          hint="Отдельная позиция для продажи по граммовкам: остаток учитывается в граммах, продажа развеса не резервирует целые блины."
          picker={loosePicker}
          linkedProductId={draft.looseAssortmentId}
          onSelect={(product) => selectMoyskladItem(product, "loose")}
          onClear={() => clearMoyskladItem("loose")}
        />
      )}
      {hasGramVariants && (
        <section className="admin-gram-variants">
            <div>
              <h3>Продажа по граммовкам</h3>
              <p>
                Для порций задайте вес и конечную цену. Для целого блина задайте
                вес, цену и скидку выше. Скидка применяется только к целому блину.
              </p>
            </div>
            <label>
              Вес целого блина, г
              <input
                type="number"
                min="1"
                max="10000"
                step="1"
                value={draft.wholeWeightGrams}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    wholeWeightGrams: event.target.value,
                  }))
                }
                required
              />
            </label>
            {draft.gramVariants.map((variant, index) => (
              <div className="admin-gram-variant" key={`variant-${index}`}>
                <div className="admin-fields-grid">
                  <label>
                    Вес, г
                    <input
                      type="number"
                      min="1"
                      max="10000"
                      step="1"
                      value={variant.weightGrams}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          gramVariants: current.gramVariants.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, weightGrams: event.target.value }
                              : item,
                          ),
                        }))
                      }
                      required
                    />
                  </label>
                  <label>
                    Цена за упаковку, ₽
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={variant.price}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          gramVariants: current.gramVariants.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, price: event.target.value }
                              : item,
                          ),
                        }))
                      }
                      required
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="admin-delete-button"
                  disabled={busy}
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      gramVariants: current.gramVariants.filter(
                        (_, itemIndex) => itemIndex !== index,
                      ),
                    }))
                  }
                >
                  Удалить граммовку
                </button>
              </div>
            ))}
            <button
              type="button"
              className="admin-secondary-button"
              disabled={busy}
              onClick={() => {
                setDraft((current) => ({
                  ...current,
                  gramVariants: [
                    ...current.gramVariants,
                    {
                      weightGrams: "",
                      price: "",
                    } satisfies GramVariantDraft,
                  ],
                }));
              }}
            >
              Добавить граммовку
            </button>
        </section>
      )}
      <label>
        Описание
        <textarea
          rows={5}
          value={draft.description}
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              description: event.target.value,
            }))
          }
          required
        />
      </label>
      <label>
        Характеристики (одна строка на пункт, формат: «Название | значение»)
        <textarea
          rows={4}
          value={detailsText}
          onChange={(event) => setDetailsText(event.target.value)}
        />
      </label>
      <div className="admin-image-heading">
        <h3>Фотографии</h3>
        <div className="admin-image-actions">
          <button
            type="button"
            className="admin-secondary-button"
            onClick={openImageLibrary}
            disabled={busy}
          >
            Выбрать из каталога
          </button>
          <label className="admin-upload-button">
            Загрузить фото
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) uploadImage(file);
                event.currentTarget.value = "";
              }}
            />
          </label>
        </div>
      </div>
      {mediaOpen && (
        <div className="admin-media-library">
          {mediaImages.length ? (
            mediaImages.map((image) => {
              const isSelected = draft.images.some(
                (item) => item.url === image.url,
              );
              return (
                <div className="admin-media-item" key={image.url}>
                  <button
                    type="button"
                    className="admin-media-image"
                    disabled={isSelected}
                    onClick={() => addImageFromLibrary(image)}
                  >
                    <span>
                      <Image
                        src={image.url}
                        alt={image.alt}
                        fill
                        sizes="100px"
                      />
                    </span>
                    {isSelected ? "Уже выбрано" : "Добавить"}
                  </button>
                  {canDeleteImages && image.uploaded && (
                    <button
                      type="button"
                      className="admin-media-delete"
                      disabled={busy || image.inUse || isSelected}
                      title={
                        image.inUse
                          ? "Сначала удалите фотографию из карточек товаров."
                          : isSelected
                            ? "Сначала уберите фотографию из текущего товара."
                            : "Удалить загруженный файл"
                      }
                      onClick={() => deleteLibraryImage(image)}
                    >
                      {image.inUse
                        ? "Используется в каталоге"
                        : isSelected
                          ? "Выбрано в товаре"
                          : "Удалить файл"}
                    </button>
                  )}
                </div>
              );
            })
          ) : (
            <p>В каталоге пока нет фотографий.</p>
          )}
        </div>
      )}
      {draft.images.length === 0 ? (
        <p className="admin-image-hint">
          Добавьте хотя бы одно фото или выберите существующее из каталога.
        </p>
      ) : (
        <div className="admin-image-grid">
          {draft.images.map((image, index) => (
            <div className="admin-image-card" key={`${image.url}-${index}`}>
              <div className="admin-image-preview">
                <Image src={image.url} alt={image.alt} fill sizes="160px" />
              </div>
              <label>
                <input
                  type="radio"
                  name="cover"
                  checked={image.isCover}
                  onChange={() =>
                    setDraft((current) => ({
                      ...current,
                      images: current.images.map((item, itemIndex) => ({
                        ...item,
                        isCover: itemIndex === index,
                      })),
                    }))
                  }
                />
                Фото карточки
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={image.showInGallery}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      images: current.images.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, showInGallery: event.target.checked }
                          : item,
                      ),
                    }))
                  }
                />
                В галерее
              </label>
              <button
                type="button"
                className="admin-remove-image"
                onClick={() =>
                  setDraft((current) => {
                    const images = current.images
                      .filter((_, itemIndex) => itemIndex !== index)
                      .map((item, itemIndex) => ({
                        ...item,
                        sortOrder: itemIndex,
                      }));
                    if (image.isCover && images[0]) images[0].isCover = true;
                    return { ...current, images };
                  })
                }
              >
                Убрать
              </button>
            </div>
          ))}
        </div>
      )}
      {!canSaveMoyskladLinks && (
        <p className="admin-error" role="alert">
          {hasGramVariants
            ? "Укажите обе позиции МойСклад — для целого блина и для развеса, вес целого блина и веса с ценами порций меньше целого блина."
            : "Чтобы сохранить товар, сначала свяжите его с позицией МойСклад."}
        </p>
      )}
      <button
        className="admin-save-button"
        type="submit"
        disabled={busy || !canSaveMoyskladLinks}
      >
        {busy ? "Сохранение…" : "Сохранить чай"}
      </button>
      {editing && canDeleteTea && (
        <button
          className="admin-delete-button"
          type="button"
          onClick={() => {
            const tea = teas.find((item) => item.id === Number(selectedId));
            if (tea) requestDeleteTea(tea);
          }}
          disabled={busy}
        >
          Удалить товар
        </button>
      )}
    </form>
  );
}
