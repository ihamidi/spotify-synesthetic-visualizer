import { describe, expect, it } from 'vitest'
import { base64UrlEncode, createCodeChallenge, randomString } from './pkce'

const RFC7636_VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
const RFC7636_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'

describe('PKCE helpers', () => {
  it('matches the RFC 7636 S256 test vector', async () => {
    await expect(createCodeChallenge(RFC7636_VERIFIER)).resolves.toBe(RFC7636_CHALLENGE)
  })

  it('base64url encodes without padding or unsafe characters', () => {
    expect(base64UrlEncode(new Uint8Array([0xfb, 0xff]))).toBe('-_8')
    expect(base64UrlEncode(new TextEncoder().encode('hello'))).toBe('aGVsbG8')
  })

  it('generates URL-safe verifiers of the requested length', () => {
    const value = randomString(64)
    expect(value).toHaveLength(64)
    expect(value).toMatch(/^[A-Za-z0-9\-_]+$/)
    expect(randomString(64)).not.toBe(value)
  })
})
