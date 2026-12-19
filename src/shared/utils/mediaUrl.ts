export const MEDIA_PROTOCOL = 'tour-media'

export function getMediaUrl(key: string): string {
  return `${MEDIA_PROTOCOL}://cache/${encodeURIComponent(key)}`
}
