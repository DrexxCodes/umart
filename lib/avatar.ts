// lib/avatar.ts — profile pictures drawn on the device with DiceBear's "Jonna" style (CC0).
import { Avatar, Style } from '@dicebear/core'
import jonna from '@dicebear/styles/jonna.json'

const style = new Style(jonna)
const drawn = new Map<string, string>()

/** The same seed (a user id) always gives the same face. */
export function avatarUri(seed: string) {
  let uri = drawn.get(seed)
  if (!uri) {
    uri = new Avatar(style, { seed, size: 96 }).toDataUri()
    drawn.set(seed, uri)
  }
  return uri
}
