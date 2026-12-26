/**
 * PKCE helpers (RFC 7636) for Spotify's Authorization Code flow.
 * These run entirely in the browser; no client secret is ever involved.
 */

// 64 characters = power of two, so masking a random byte is unbiased.
const VERIFIER_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

/** Cryptographically random string using the RFC 7636 unreserved alphabet. */
export function randomString(length = 64): string {
  const cryptoApi = globalThis.crypto
  if (!cryptoApi?.getRandomValues) {
    throw new Error('Secure random numbers are unavailable in this browser context.')
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(length))
  let result = ''
  for (let index = 0; index < length; index += 1) {
    result += VERIFIER_ALPHABET[bytes[index] & 63]
  }
  return result
}

/** S256 code challenge: BASE64URL(SHA-256(ASCII(verifier))). */
export async function createCodeChallenge(verifier: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new Error('Web Crypto is unavailable. Open the app on localhost or over HTTPS.')
  }
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64UrlEncode(new Uint8Array(digest))
}
