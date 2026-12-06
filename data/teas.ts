export type TeaImage = {
  id?: string;
  url: string;
  alt: string;
  sortOrder: number;
  isCover: boolean;
  showInGallery: boolean;
};

export type TeaGramVariant = {
  weightGrams: number;
  price: number;
};

export type Tea = {
  id: number;
  moyskladAssortmentId: string | null;
  looseAssortmentId: string | null;
  availableStock?: number | null;
  looseStock?: number | null;
  type: string;
  name: string;
  shortDesc: string;
  price: string;
  discountPercent: number;
  unit: string;
  description: string;
  details: [string, string][];
  images: TeaImage[];
  sellByWeight: boolean;
  wholeWeightGrams: number | null;
  gramVariants: TeaGramVariant[];
  isActive: boolean;
  sortOrder: number;
};
