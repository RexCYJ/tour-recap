declare module 'heic-decode' {
  export interface HeicDecodeResult {
    width: number
    height: number
    data: Uint8Array | Uint8ClampedArray
  }
  export default function decode(options: {
    buffer: ArrayBuffer | Uint8Array | Buffer
  }): Promise<HeicDecodeResult>
}
