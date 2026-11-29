const PBKDF2_ITERATIONS = 600_000
const SALT_BYTES = 16
const IV_BYTES = 12
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const VAULT_STORAGE_KEY = 'lt_sec_vault_v2'
const LOCKOUT_STORAGE_KEY = 'lt_sec_lock_v2'

export const STEP_PROCESS_MS = 5_000
export const MAX_FAILED_ATTEMPTS = 3
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000

export interface SaltedHash {
  salt: string
  hash: string
  iterations: number
}

export interface EncryptedBlob {
  salt: string
  iv: string
  ciphertext: string
  iterations: number
}

export interface KeyEncryptedBlob {
  iv: string
  ciphertext: string
}

export interface AdminSecurityVault {
  version: 2
  createdAt: string
  primaryEmailHash: SaltedHash
  primaryPasswordHash: SaltedHash
  encryptedTotpSecret: EncryptedBlob
  encryptedSecurityQuestion: EncryptedBlob
  securityAnswerHash: SaltedHash
  secondaryLoginHash: SaltedHash
  secondaryPasswordHash: SaltedHash
  dualKeySalt: string
  macSalt: string
  integrityMac: string
  encryptedGithubToken?: KeyEncryptedBlob
}

export interface LockoutState {
  attempts: number
  lockedUntil: number
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function randomBytes(length: number): Uint8Array {
  const arr = new Uint8Array(length)
  crypto.getRandomValues(arr)
  return arr
}

export function generateSaltBase64(length = SALT_BYTES): string {
  return bytesToBase64(randomBytes(length))
}

/**
 * Constant-time byte array comparison to mitigate timing side-channel leaks.
 */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const len = Math.max(a.length, b.length)
  let diff = a.length ^ b.length
  for (let i = 0; i < len; i++) {
    const ba = i < a.length ? a[i] : 0
    const bb = i < b.length ? b[i] : 0
    diff |= ba ^ bb
  }
  return diff === 0
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const enc = new TextEncoder()
  return timingSafeEqual(enc.encode(a), enc.encode(b))
}

export function normalizeIdentifier(value: string): string {
  return value.trim().toLowerCase()
}

export function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function validateStrongPassword(password: string): string | null {
  if (password.length < 12) {
    return 'Minimum 12 characters required.'
  }
  if (!/[a-z]/.test(password)) {
    return 'Include a lowercase letter.'
  }
  if (!/[A-Z]/.test(password)) {
    return 'Include an uppercase letter.'
  }
  if (!/[0-9]/.test(password)) {
    return 'Include a digit.'
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Include a special character.'
  }
  return null
}

async function derivePbkdf2Bits(
  secret: string,
  salt: Uint8Array,
  iterations: number,
  lengthBits = 256
): Promise<Uint8Array> {
  const enc = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    lengthBits
  )
  return new Uint8Array(bits)
}

export async function runDummyKdfWork(): Promise<void> {
  await derivePbkdf2Bits('dummy-work', randomBytes(SALT_BYTES), PBKDF2_ITERATIONS, 256)
}

export async function hashSecret(
  secret: string,
  iterations = PBKDF2_ITERATIONS
): Promise<SaltedHash> {
  const salt = randomBytes(SALT_BYTES)
  const derived = await derivePbkdf2Bits(secret, salt, iterations, 256)
  return {
    salt: bytesToBase64(salt),
    hash: bytesToBase64(derived),
    iterations,
  }
}

export async function verifySecret(secret: string, record: SaltedHash): Promise<boolean> {
  try {
    const salt = base64ToBytes(record.salt)
    const expected = base64ToBytes(record.hash)
    const derived = await derivePbkdf2Bits(secret, salt, record.iterations, expected.length * 8)
    return timingSafeEqual(derived, expected)
  } catch {
    return false
  }
}

async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const enc = new TextEncoder()
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function deriveNonExtractableSessionKey(
  primaryPassword: string,
  secondaryPassword: string,
  dualKeySaltB64: string
): Promise<CryptoKey> {
  const combined = `${primaryPassword}\u0000${secondaryPassword}`
  return deriveAesGcmKey(combined, base64ToBytes(dualKeySaltB64), PBKDF2_ITERATIONS)
}

export async function encryptWithSessionKey(
  plaintext: string,
  key: CryptoKey
): Promise<KeyEncryptedBlob> {
  const iv = randomBytes(IV_BYTES)
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    new TextEncoder().encode(plaintext)
  )
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
  }
}

export async function decryptWithSessionKey(
  blob: KeyEncryptedBlob,
  key: CryptoKey
): Promise<string | null> {
  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(base64ToBytes(blob.iv)) },
      key,
      toArrayBuffer(base64ToBytes(blob.ciphertext))
    )
    return new TextDecoder().decode(plainBuf)
  } catch {
    return null
  }
}

export async function encryptText(
  plaintext: string,
  passphrase: string,
  iterations = PBKDF2_ITERATIONS
): Promise<EncryptedBlob> {
  const salt = randomBytes(SALT_BYTES)
  const iv = randomBytes(IV_BYTES)
  const key = await deriveAesGcmKey(passphrase, salt, iterations)
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    new TextEncoder().encode(plaintext)
  )
  return {
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    iterations,
  }
}

export async function decryptText(blob: EncryptedBlob, passphrase: string): Promise<string | null> {
  try {
    const salt = base64ToBytes(blob.salt)
    const iv = base64ToBytes(blob.iv)
    const ciphertext = base64ToBytes(blob.ciphertext)
    const key = await deriveAesGcmKey(passphrase, salt, blob.iterations)
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext)
    )
    return new TextDecoder().decode(plainBuf)
  } catch {
    return null
  }
}

// ==========================================
// RFC 6238 TOTP (2FA Authenticator Support)
// ==========================================

export function generateTotpSecretBase32(byteLength = 20): string {
  const bytes = randomBytes(byteLength)
  let bits = 0
  let value = 0
  let output = ''

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i]
    bits += 8
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  }
  return output
}

function base32ToBytes(base32: string): Uint8Array {
  const cleaned = base32.toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const out: number[] = []

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i])
    if (idx === -1) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return new Uint8Array(out)
}

export function buildOtpAuthUri(secretBase32: string, accountLabel: string): string {
  const issuer = 'Portfolio'
  const label = encodeURIComponent(`${issuer}:${accountLabel}`)
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  })
  return `otpauth://totp/${label}?${params.toString()}`
}

async function generateTotpCodeForCounter(secretBytes: Uint8Array, counter: number): Promise<string> {
  const counterBuf = new ArrayBuffer(8)
  const view = new DataView(counterBuf)
  const high = Math.floor(counter / 0x100000000)
  const low = counter >>> 0
  view.setUint32(0, high, false)
  view.setUint32(4, low, false)

  const hmacKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(secretBytes),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  )
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, counterBuf))
  const offset = signature[signature.length - 1] & 0x0f
  const binary =
    ((signature[offset] & 0x7f) << 24) |
    ((signature[offset + 1] & 0xff) << 16) |
    ((signature[offset + 2] & 0xff) << 8) |
    (signature[offset + 3] & 0xff)

  return String(binary % 1_000_000).padStart(6, '0')
}

export async function verifyTotpCode(
  secretBase32: string,
  userCode: string,
  windowSteps = 1
): Promise<boolean> {
  const cleaned = userCode.replace(/\s+/g, '')
  if (!/^\d{6}$/.test(cleaned)) return false

  const secretBytes = base32ToBytes(secretBase32)
  if (secretBytes.length < 10) return false

  const currentCounter = Math.floor(Date.now() / 1000 / 30)
  let matched = false
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = await generateTotpCodeForCounter(secretBytes, currentCounter + delta)
    if (timingSafeStringEqual(cleaned, expected)) {
      matched = true
    }
  }
  return matched
}

// ==========================================
// Keyed HMAC-SHA-256 Vault Sealing & Storage
// ==========================================

function canonicalVaultPayload(vault: Omit<AdminSecurityVault, 'integrityMac'>): string {
  return JSON.stringify({
    version: vault.version,
    createdAt: vault.createdAt,
    primaryEmailHash: vault.primaryEmailHash,
    primaryPasswordHash: vault.primaryPasswordHash,
    encryptedTotpSecret: vault.encryptedTotpSecret,
    encryptedSecurityQuestion: vault.encryptedSecurityQuestion,
    securityAnswerHash: vault.securityAnswerHash,
    secondaryLoginHash: vault.secondaryLoginHash,
    secondaryPasswordHash: vault.secondaryPasswordHash,
    dualKeySalt: vault.dualKeySalt,
    macSalt: vault.macSalt,
    encryptedGithubToken: vault.encryptedGithubToken ?? null,
  })
}

export async function deriveVaultMacKey(
  primaryPassword: string,
  secondaryPassword: string,
  macSaltB64: string
): Promise<CryptoKey> {
  const combined = `${primaryPassword}\u0000${secondaryPassword}`
  const rawBits = await derivePbkdf2Bits(combined, base64ToBytes(macSaltB64), PBKDF2_ITERATIONS, 256)
  return crypto.subtle.importKey(
    'raw',
    toArrayBuffer(rawBits),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
}

export async function sealVaultWithMacKey(
  unsigned: Omit<AdminSecurityVault, 'integrityMac'>,
  macKey: CryptoKey
): Promise<AdminSecurityVault> {
  const canonical = canonicalVaultPayload(unsigned)
  const macBuf = await crypto.subtle.sign('HMAC', macKey, new TextEncoder().encode(canonical))
  return {
    ...unsigned,
    integrityMac: bytesToBase64(new Uint8Array(macBuf)),
  }
}

export async function verifyVaultMac(
  vault: AdminSecurityVault,
  macKey: CryptoKey
): Promise<boolean> {
  try {
    const { integrityMac, ...rest } = vault
    const canonical = canonicalVaultPayload(rest)
    const expectedMac = new Uint8Array(
      await crypto.subtle.sign('HMAC', macKey, new TextEncoder().encode(canonical))
    )
    const actualMac = base64ToBytes(integrityMac)
    return timingSafeEqual(expectedMac, actualMac)
  } catch {
    return false
  }
}

export function isVaultShapeValid(parsed: unknown): parsed is AdminSecurityVault {
  if (!parsed || typeof parsed !== 'object') return false
  const v = parsed as Partial<AdminSecurityVault>
  return Boolean(
    v.version === 2 &&
      typeof v.createdAt === 'string' &&
      v.primaryEmailHash?.hash &&
      v.primaryPasswordHash?.hash &&
      v.encryptedTotpSecret?.ciphertext &&
      v.encryptedSecurityQuestion?.ciphertext &&
      v.securityAnswerHash?.hash &&
      v.secondaryLoginHash?.hash &&
      v.secondaryPasswordHash?.hash &&
      typeof v.dualKeySalt === 'string' &&
      typeof v.macSalt === 'string' &&
      typeof v.integrityMac === 'string'
  )
}

export function loadVault(): AdminSecurityVault | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    return isVaultShapeValid(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveVault(vault: AdminSecurityVault): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault))
}

export function clearVault(): void {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(VAULT_STORAGE_KEY)
  window.localStorage.removeItem(LOCKOUT_STORAGE_KEY)
  // Also purge any legacy v1 keys
  window.localStorage.removeItem('lt_sec_vault_v1')
  window.localStorage.removeItem('lt_sec_lock_v1')
}

export function loadLockoutState(): LockoutState {
  if (typeof window === 'undefined') return { attempts: 0, lockedUntil: 0 }
  try {
    const raw = window.localStorage.getItem(LOCKOUT_STORAGE_KEY)
    if (!raw) return { attempts: 0, lockedUntil: 0 }
    const parsed = JSON.parse(raw) as Partial<LockoutState>
    return {
      attempts: typeof parsed.attempts === 'number' && parsed.attempts >= 0 ? parsed.attempts : 0,
      lockedUntil:
        typeof parsed.lockedUntil === 'number' && parsed.lockedUntil >= 0 ? parsed.lockedUntil : 0,
    }
  } catch {
    return { attempts: 0, lockedUntil: 0 }
  }
}

export function recordFailedAuthAttempt(): LockoutState {
  const current = loadLockoutState()
  const nextAttempts = current.attempts + 1
  const lockedUntil =
    nextAttempts >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCKOUT_DURATION_MS : current.lockedUntil
  const next: LockoutState = { attempts: nextAttempts, lockedUntil }
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(next))
  }
  return next
}

export function resetLockoutState(): void {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(LOCKOUT_STORAGE_KEY)
}

/**
 * Enforces a strict minimum processing duration (5,000ms) for every auth phase
 * to throttle brute-force attempts and prevent timing side-channel leaks.
 */
export async function runWithMinimumStepDelay<T>(
  work: () => Promise<T>,
  minMs = STEP_PROCESS_MS
): Promise<T> {
  const startedAt = performance.now()
  const result = await work()
  const elapsed = performance.now() - startedAt
  if (elapsed < minMs) {
    await new Promise((resolve) => window.setTimeout(resolve, minMs - elapsed))
  }
  return result
}
