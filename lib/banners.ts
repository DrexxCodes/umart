// lib/banners.ts — home page banners, shared by the API, admin page and carousel.

export const MAX_BANNERS = 6
export const BANNER_SIZE = { width: 1200, height: 600 } // 2:1
export const BANNER_CACHE_KEY = 'umart_banners_v1'

export type BannerLinkType = 'page' | 'category' | 'external'

export interface Banner {
  id: string
  imageUrl: string
  imagePublicId: string
  linkType: BannerLinkType
  link: string
}

export const APP_PAGES = [
  { label: 'All categories', href: '/categories' },
  { label: 'Start selling', href: '/seller/upgrade' },
  { label: 'Referrals', href: '/referrals' },
  { label: 'Chat', href: '/chat' },
  { label: 'History', href: '/transactions' },
  { label: 'Disputes', href: '/disputes' },
  { label: 'Profile', href: '/profile' },
]

export function isValidLink(type: BannerLinkType, link: string) {
  if (type === 'external') return /^https:\/\/[^\s]+\.[^\s]+$/i.test(link)
  // Internal paths only: one leading slash, so "//other-site.com" can't pass
  if (!/^\/(?![/\\])/.test(link)) return false
  return type === 'category' ? link.startsWith('/categories/') : type === 'page'
}
