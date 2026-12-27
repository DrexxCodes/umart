// lib/imagery.ts — decorative Unsplash photos (never used to represent a seller's item).
const unsplash = (id: string, w = 900) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=70`

export const HERO_IMAGE = unsplash('photo-1505740420928-5e560c06d30e', 1100)

const CATEGORY_PHOTOS: Record<string, string> = {
  phones: 'photo-1511707171634-5f897ff02aa9',
  laptops: 'photo-1496181133206-80ce9b88a853',
  tablets: 'photo-1544244015-0df4b3ffc6b0',
  cameras: 'photo-1516035069371-29a1b244cc32',
  audio: 'photo-1505740420928-5e560c06d30e',
  gaming: 'photo-1606144042614-b2417e99c4e3',
  fashion: 'photo-1445205170230-053b83016050',
  furniture: 'photo-1555041469-a586c61ea9bc',
}

export function categoryImage(id: string): string | null {
  const photo = CATEGORY_PHOTOS[id.toLowerCase()]
  return photo ? unsplash(photo, 500) : null
}
