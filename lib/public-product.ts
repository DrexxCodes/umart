// lib/public-product.ts — what a buyer is allowed to see of a product document.
// aiConfig holds the seller's price floor and private notes: never send it out.
export function toPublicProduct<T extends Record<string, any>>(product: T) {
  const { aiConfig, ...rest } = product
  return {
    ...rest,
    aiConfig: aiConfig?.enabled ? { tone: aiConfig.tone, hasAI: true } : null,
  }
}
