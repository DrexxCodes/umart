import { avatarUri } from '@/lib/avatar'

export function UserAvatar({ seed, className = 'h-10 w-10' }: { seed: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={avatarUri(seed)} alt="" className={`${className} shrink-0 rounded-full bg-muted`} />
}
