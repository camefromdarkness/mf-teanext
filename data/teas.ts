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
  moyskladAssortmentId: string;
  availableStock?: number | null;
};

export type Tea = {
  id: number;
  moyskladAssortmentId: string | null;
  availableStock?: number | null;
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
  gramVariants: TeaGramVariant[];
  isActive: boolean;
  sortOrder: number;
};
