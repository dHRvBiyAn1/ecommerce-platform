import { z } from "zod";

/** What a seller has to fill in for a product. */
export const ProductSchema = z.object({
  sku: z.string().min(2),
  name: z.string().min(2),
  description: z.string().min(10),
  categoryId: z.string().min(1),
  price: z.coerce.number().positive(),
  stockQuantity: z.coerce.number().int().nonnegative(),
});

const words = z.array(z.string());
const amount = z.number().positive().nullable();

/** Everything the product editor shows. */
export const ProductFormSchema = ProductSchema.extend({
  compareAtPrice: amount,
  costPrice: amount,
  images: words,
  brand: z.string(),
  material: z.string(),
  tags: words,
  colours: words,
  features: words,
  family: z.string(),
  edition: z.string(),
  shipsFast: z.boolean(),
  weight: amount,
  hsCode: z.string().regex(/^[\d.]{4,12}$/, "Only digits and dots, like 8518.30").or(z.literal("")),
}).refine((p) => !p.compareAtPrice || p.compareAtPrice > p.price, {
  path: ["compareAtPrice"],
  message: "Has to be higher than the price",
});
