export interface ParsedProduct {
  name: string;
  sku?: string;
  description?: string;
  price?: number;
  stock?: number;
  minStock?: number;
  categoryId?: string;
  suggestedCategoryName?: string;
}
