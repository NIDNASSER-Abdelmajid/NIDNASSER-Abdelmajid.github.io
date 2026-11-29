import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Eye, EyeOff, Loader2, Lock, Upload } from 'lucide-react'
import QRCode from 'qrcode'
import {
  type AdminSecurityVault,
  STEP_PROCESS_MS,
  buildOtpAuthUri,
  decryptText,
  deriveNonExtractableSessionKey,
  deriveVaultMacKey,
  encryptText,
  generateSaltBase64,
  generateTotpSecretBase32,
  hashSecret,
  isVaultShapeValid,
  loadLockoutState,
  loadVault,
  normalizeAnswer,
  normalizeIdentifier,
  recordFailedAuthAttempt,
  resetLockoutState,
  runDummyKdfWork,
  runWithMinimumStepDelay,
  saveVault,
  sealVaultWithMacKey,
  validateStrongPassword,
  verifySecret,
  verifyTotpCode,
  verifyVaultMac,
} from '../../utils/adminCrypto'

export interface AuthenticatedSession {
  vault: AdminSecurityVault
  sessionKey: CryptoKey
  macKey: CryptoKey
  authenticatedAt: number
}

interface AdminAuthGateProps {
  onAuthenticated: (session: AuthenticatedSession) => void
}

type InternalStage = 'a' | 'b' | 'c' | 'd'

export function AdminAuthGate({ onAuthenticated }: AdminAuthGateProps) {
  const [vault, setVault] = useState<AdminSecurityVault | null>(() => loadVault())
  const mode: 'setup' | 'login' = vault ? 'login' : 'setup'

  const [stage, setStage] = useState<InternalStage>('a')
  const [processing, setProcessing] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Lockout state
  const [lockoutUntil, setLockoutUntil] = useState<number>(() => loadLockoutState().lockedUntil)
  const [nowTs, setNowTs] = useState<number>(() => Date.now())

  // Stage A inputs
  const [primaryEmail, setPrimaryEmail] = useState('')
  const [primaryPassword, setPrimaryPassword] = useState('')
  const [primaryPasswordConfirm, setPrimaryPasswordConfirm] = useState('')
  const [showPrimaryPw, setShowPrimaryPw] = useState(false)

  // Stage B inputs
  const [setupTotpSecret, setSetupTotpSecret] = useState('')
  const [setupQrDataUrl, setSetupQrDataUrl] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [copiedSecret, setCopiedSecret] = useState(false)

  // Stage C inputs
  const [setupQuestion, setSetupQuestion] = useState('')
  const [decryptedQuestion, setDecryptedQuestion] = useState('')
  const [securityAnswer, setSecurityAnswer] = useState('')

  // Stage D inputs
  const [secondaryLogin, setSecondaryLogin] = useState('')
  const [secondaryPassword, setSecondaryPassword] = useState('')
  const [secondaryPasswordConfirm, setSecondaryPasswordConfirm] = useState('')
  const [showSecondaryPw, setShowSecondaryPw] = useState(false)

  // Ephemeral in-memory buffers (never persisted, wiped on completion/error/unmount)
  const setupMemRef = useRef<{
    primaryEmailNorm: string
    primaryPasswordRaw: string
    primaryEmailHash?: Awaited<ReturnType<typeof hashSecret>>
    primaryPasswordHash?: Awaited<ReturnType<typeof hashSecret>>
    encryptedTotpSecret?: Awaited<ReturnType<typeof encryptText>>
    encryptedSecurityQuestion?: Awaited<ReturnType<typeof encryptText>>
    securityAnswerHash?: Awaited<ReturnType<typeof hashSecret>>
  }>({
    primaryEmailNorm: '',
    primaryPasswordRaw: '',
  })

  const loginMemRef = useRef<{
    primaryPasswordRaw: string
    decryptedTotpSecret: string
    aOk: boolean
    bOk: boolean
    cOk: boolean
  }>({
    primaryPasswordRaw: '',
    decryptedTotpSecret: '',
    aOk: false,
    bOk: false,
    cOk: false,
  })

  const importInputRef = useRef<HTMLInputElement>(null)

  // Wipe ephemeral memory on unmount
  useEffect(() => {
    return () => {
      setupMemRef.current = { primaryEmailNorm: '', primaryPasswordRaw: '' }
      loginMemRef.current = {
        primaryPasswordRaw: '',
        decryptedTotpSecret: '',
        aOk: false,
        bOk: false,
        cOk: false,
      }
    }
  }, [])

  // Lockout countdown tick
  useEffect(() => {
    if (lockoutUntil <= Date.now()) return
    const id = window.setInterval(() => {
      const t = Date.now()
      setNowTs(t)
      if (t >= lockoutUntil) {
        resetLockoutState()
        setLockoutUntil(0)
      }
    }, 1000)
    return () => window.clearInterval(id)
  }, [lockoutUntil])

  const isLockedOut = lockoutUntil > nowTs
  const lockoutMinutes = Math.ceil(Math.max(0, lockoutUntil - nowTs) / 60000)

  const wipeAndResetLogin = (message: string) => {
    loginMemRef.current = {
      primaryPasswordRaw: '',
      decryptedTotpSecret: '',
      aOk: false,
      bOk: false,
      cOk: false,
    }
    setPrimaryEmail('')
    setPrimaryPassword('')
    setTotpCode('')
    setDecryptedQuestion('')
    setSecurityAnswer('')
    setSecondaryLogin('')
    setSecondaryPassword('')
    setStage('a')
    setErrorMsg(message)
  }

  const handleImportVault = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as unknown
      if (!isVaultShapeValid(parsed)) {
        setErrorMsg('Invalid vault file.')
        return
      }
      saveVault(parsed)
      setVault(parsed)
      setStage('a')
      setErrorMsg(null)
    } catch {
      setErrorMsg('Invalid vault file.')
    } finally {
      if (importInputRef.current) importInputRef.current.value = ''
    }
  }

  // Stage A: Primary Email + Password
  const handleStageA = async (e: React.FormEvent) => {
    e.preventDefault()
    if (processing || isLockedOut) return
    setErrorMsg(null)

    const emailNorm = normalizeIdentifier(primaryEmail)
    if (!emailNorm || !emailNorm.includes('@')) {
      setErrorMsg('Enter a valid email.')
      return
    }

    if (mode === 'setup') {
      const pwErr = validateStrongPassword(primaryPassword)
      if (pwErr) {
        setErrorMsg(pwErr)
        return
      }
      if (primaryPassword !== primaryPasswordConfirm) {
        setErrorMsg('Passwords do not match.')
        return
      }

      setProcessing(true)
      try {
        const res = await runWithMinimumStepDelay(async () => {
          const [emailHash, pwHash] = await Promise.all([
            hashSecret(emailNorm),
            hashSecret(primaryPassword),
          ])
          const secret = generateTotpSecretBase32(20)
          const uri = buildOtpAuthUri(secret, emailNorm)
          const qr = await QRCode.toDataURL(uri, {
            width: 210,
            margin: 2,
            color: { dark: '#0a0a0a', light: '#ffffff' },
          })
          return { emailHash, pwHash, secret, qr }
        }, STEP_PROCESS_MS)

        setupMemRef.current = {
          primaryEmailNorm: emailNorm,
          primaryPasswordRaw: primaryPassword,
          primaryEmailHash: res.emailHash,
          primaryPasswordHash: res.pwHash,
        }
        setSetupTotpSecret(res.secret)
        setSetupQrDataUrl(res.qr)
        setPrimaryPassword('')
        setPrimaryPasswordConfirm('')
        setStage('b')
      } finally {
        setProcessing(false)
      }
      return
    }

    // Zero-oracle Login Stage A: never reveals pass/fail here
    if (!vault) return
    if (!primaryPassword) {
      setErrorMsg('Enter your password.')
      return
    }

    setProcessing(true)
    const rawPw = primaryPassword
    setPrimaryPassword('')
    try {
      const res = await runWithMinimumStepDelay(async () => {
        const [emailOk, pwOk] = await Promise.all([
          verifySecret(emailNorm, vault.primaryEmailHash),
          verifySecret(rawPw, vault.primaryPasswordHash),
        ])

        if (emailOk && pwOk) {
          const [totpSecret, questionText] = await Promise.all([
            decryptText(vault.encryptedTotpSecret, rawPw),
            decryptText(vault.encryptedSecurityQuestion, rawPw),
          ])
          if (totpSecret && questionText) {
            return { ok: true, totpSecret, questionText }
          }
        } else {
          // Constant computational work when invalid to eliminate timing/CPU oracle
          await runDummyKdfWork()
        }
        return { ok: false, totpSecret: '', questionText: '' }
      }, STEP_PROCESS_MS)

      loginMemRef.current = {
        primaryPasswordRaw: res.ok ? rawPw : '',
        decryptedTotpSecret: res.totpSecret,
        aOk: res.ok,
        bOk: false,
        cOk: false,
      }
      setDecryptedQuestion(res.questionText || 'Security verification')
      setStage('b')
    } finally {
      setProcessing(false)
    }
  }

  // Stage B: 2FA Code
  const handleStageB = async (e: React.FormEvent) => {
    e.preventDefault()
    if (processing || isLockedOut) return
    setErrorMsg(null)

    const code = totpCode.replace(/\s+/g, '')
    if (!/^\d{6}$/.test(code)) {
      setErrorMsg('Enter the 6-digit code.')
      return
    }

    if (mode === 'setup') {
      setProcessing(true)
      try {
        const res = await runWithMinimumStepDelay(async () => {
          const valid = await verifyTotpCode(setupTotpSecret, code, 1)
          if (!valid) return { valid: false, encrypted: null }
          const encrypted = await encryptText(
            setupTotpSecret,
            setupMemRef.current.primaryPasswordRaw
          )
          return { valid: true, encrypted }
        }, STEP_PROCESS_MS)

        setTotpCode('')
        if (!res.valid || !res.encrypted) {
          setErrorMsg('Invalid code.')
          return
        }

        setupMemRef.current.encryptedTotpSecret = res.encrypted
        setSetupTotpSecret('')
        setSetupQrDataUrl('')
        setStage('c')
      } finally {
        setProcessing(false)
      }
      return
    }

    // Zero-oracle Login Stage B: silently validates and advances without leaking result
    setProcessing(true)
    setTotpCode('')
    try {
      const secret = loginMemRef.current.decryptedTotpSecret
      loginMemRef.current.decryptedTotpSecret = ''

      const valid = await runWithMinimumStepDelay(async () => {
        if (!loginMemRef.current.aOk || !secret) {
          return false
        }
        return verifyTotpCode(secret, code, 1)
      }, STEP_PROCESS_MS)

      loginMemRef.current.bOk = valid
      setStage('c')
    } finally {
      setProcessing(false)
    }
  }

  // Stage C: Security Question (always shows intentional "Incorrect answer." and advances to Stage D)
  const handleStageC = async (e: React.FormEvent) => {
    e.preventDefault()
    if (processing || isLockedOut) return
    setErrorMsg(null)

    const ansNorm = normalizeAnswer(securityAnswer)
    if (ansNorm.length < 3) {
      setErrorMsg('Enter an answer.')
      return
    }

    if (mode === 'setup') {
      const q = setupQuestion.trim()
      if (q.length < 4) {
        setErrorMsg('Enter a question.')
        return
      }

      setProcessing(true)
      setSecurityAnswer('')
      try {
        const res = await runWithMinimumStepDelay(async () => {
          const [encryptedQuestion, ansHash] = await Promise.all([
            encryptText(q, setupMemRef.current.primaryPasswordRaw),
            hashSecret(ansNorm),
          ])
          return { encryptedQuestion, ansHash }
        }, STEP_PROCESS_MS)

        setupMemRef.current.encryptedSecurityQuestion = res.encryptedQuestion
        setupMemRef.current.securityAnswerHash = res.ansHash
        setSetupQuestion('')
        setErrorMsg('Incorrect answer.')
        setStage('d')
      } finally {
        setProcessing(false)
      }
      return
    }

    // Zero-oracle Login Stage C
    if (!vault) return
    setProcessing(true)
    setSecurityAnswer('')
    try {
      const ansOk = await runWithMinimumStepDelay(
        async () => verifySecret(ansNorm, vault.securityAnswerHash),
        STEP_PROCESS_MS
      )

      loginMemRef.current.cOk = ansOk
      setDecryptedQuestion('')
      setErrorMsg('Incorrect answer.')
      setStage('d')
    } finally {
      setProcessing(false)
    }
  }

  // Stage D: Secondary Login + Full-Chain Final Attestation
  const handleStageD = async (e: React.FormEvent) => {
    e.preventDefault()
    if (processing || isLockedOut) return
    setErrorMsg(null)

    const secNorm = normalizeIdentifier(secondaryLogin)
    if (secNorm.length < 3) {
      setErrorMsg('Enter a login identifier.')
      return
    }

    if (mode === 'setup') {
      if (secNorm === setupMemRef.current.primaryEmailNorm) {
        setErrorMsg('Must differ from primary email.')
        return
      }
      const pwErr = validateStrongPassword(secondaryPassword)
      if (pwErr) {
        setErrorMsg(pwErr)
        return
      }
      if (secondaryPassword === setupMemRef.current.primaryPasswordRaw) {
        setErrorMsg('Must differ from primary password.')
        return
      }
      if (secondaryPassword !== secondaryPasswordConfirm) {
        setErrorMsg('Passwords do not match.')
        return
      }

      setProcessing(true)
      const secPwRaw = secondaryPassword
      setSecondaryPassword('')
      setSecondaryPasswordConfirm('')
      try {
        const res = await runWithMinimumStepDelay(async () => {
          const dualKeySalt = generateSaltBase64()
          const macSalt = generateSaltBase64()
          const primaryPwRaw = setupMemRef.current.primaryPasswordRaw

          const [secIdHash, secPwHash, sessionKey, macKey] = await Promise.all([
            hashSecret(secNorm),
            hashSecret(secPwRaw),
            deriveNonExtractableSessionKey(primaryPwRaw, secPwRaw, dualKeySalt),
            deriveVaultMacKey(primaryPwRaw, secPwRaw, macSalt),
          ])

          const unsigned: Omit<AdminSecurityVault, 'integrityMac'> = {
            version: 2,
            createdAt: new Date().toISOString(),
            primaryEmailHash: setupMemRef.current.primaryEmailHash!,
            primaryPasswordHash: setupMemRef.current.primaryPasswordHash!,
            encryptedTotpSecret: setupMemRef.current.encryptedTotpSecret!,
            encryptedSecurityQuestion: setupMemRef.current.encryptedSecurityQuestion!,
            securityAnswerHash: setupMemRef.current.securityAnswerHash!,
            secondaryLoginHash: secIdHash,
            secondaryPasswordHash: secPwHash,
            dualKeySalt,
            macSalt,
          }

          const sealed = await sealVaultWithMacKey(unsigned, macKey)
          return { sealed, sessionKey, macKey }
        }, STEP_PROCESS_MS)

        setupMemRef.current = { primaryEmailNorm: '', primaryPasswordRaw: '' }
        saveVault(res.sealed)
        resetLockoutState()
        setVault(res.sealed)

        onAuthenticated({
          vault: res.sealed,
          sessionKey: res.sessionKey,
          macKey: res.macKey,
          authenticatedAt: Date.now(),
        })
      } finally {
        setProcessing(false)
      }
      return
    }

    // Zero-oracle Login Stage D: final atomic check of all 4 factors + keyed vault HMAC
    if (!vault) return
    if (!secondaryPassword) {
      setErrorMsg('Enter your password.')
      return
    }

    setProcessing(true)
    const secPwRaw = secondaryPassword
    setSecondaryPassword('')
    try {
      const outcome = await runWithMinimumStepDelay(async () => {
        const [secIdOk, secPwOk] = await Promise.all([
          verifySecret(secNorm, vault.secondaryLoginHash),
          verifySecret(secPwRaw, vault.secondaryPasswordHash),
        ])

        const allStagesOk =
          loginMemRef.current.aOk &&
          loginMemRef.current.bOk &&
          loginMemRef.current.cOk &&
          secIdOk &&
          secPwOk &&
          loginMemRef.current.primaryPasswordRaw.length > 0

        if (!allStagesOk) {
          await runDummyKdfWork()
          return { granted: false as const }
        }

        const primaryPwRaw = loginMemRef.current.primaryPasswordRaw
        const [macKey, sessionKey] = await Promise.all([
          deriveVaultMacKey(primaryPwRaw, secPwRaw, vault.macSalt),
          deriveNonExtractableSessionKey(primaryPwRaw, secPwRaw, vault.dualKeySalt),
        ])
        const macValid = await verifyVaultMac(vault, macKey)
        if (!macValid) {
          return { granted: false as const }
        }
        return { granted: true as const, macKey, sessionKey }
      }, STEP_PROCESS_MS)

      // Wipe primary password immediately regardless of result
      loginMemRef.current.primaryPasswordRaw = ''

      if (!outcome.granted) {
        const lock = recordFailedAuthAttempt()
        setLockoutUntil(lock.lockedUntil)
        setNowTs(Date.now())
        wipeAndResetLogin('Access denied.')
        return
      }

      resetLockoutState()
      loginMemRef.current = {
        primaryPasswordRaw: '',
        decryptedTotpSecret: '',
        aOk: false,
        bOk: false,
        cOk: false,
      }

      onAuthenticated({
        vault,
        sessionKey: outcome.sessionKey,
        macKey: outcome.macKey,
        authenticatedAt: Date.now(),
      })
    } finally {
      setProcessing(false)
    }
  }

  const handleCopyTotpSecret = () => {
    navigator.clipboard?.writeText(setupTotpSecret).catch(() => {})
    setCopiedSecret(true)
    window.setTimeout(() => setCopiedSecret(false), 1800)
  }

  const inputCls =
    'mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 font-mono text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-50 dark:focus:border-neutral-300'
  const labelCls = 'block font-mono text-xs text-neutral-600 dark:text-neutral-400'
  const btnCls =
    'flex w-full items-center justify-center gap-2 rounded-lg bg-neutral-950 px-4 py-2.5 font-mono text-xs font-medium text-neutral-50 transition-colors hover:bg-neutral-800 disabled:opacity-60 dark:bg-neutral-50 dark:text-neutral-950 dark:hover:bg-neutral-200'

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-blueprint-grid bg-neutral-50 px-4 py-10 text-neutral-950 dark:bg-neutral-950 dark:text-neutral-50">
      <div className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl sm:p-7 dark:border-neutral-800 dark:bg-neutral-950">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-950 text-neutral-50 dark:bg-neutral-50 dark:text-neutral-950">
            <Lock className="h-4 w-4" strokeWidth={1.8} />
          </span>
          <h1 className="text-lg font-semibold tracking-tight text-neutral-950 dark:text-neutral-50">
            {mode === 'setup' ? 'Setup' : 'Sign in'}
          </h1>
        </div>

        {isLockedOut && (
          <div className="mt-5 rounded-lg border border-neutral-300 bg-neutral-100 px-3.5 py-3 font-mono text-xs text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
            Locked. Try again in {lockoutMinutes}m.
          </div>
        )}

        {errorMsg && !isLockedOut && (
          <div className="mt-5 rounded-lg border border-neutral-300 bg-neutral-100 px-3.5 py-2.5 font-mono text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100">
            {errorMsg}
          </div>
        )}

        {processing && (
          <div className="mt-6 flex items-center justify-center gap-2.5 py-8 font-mono text-xs text-neutral-600 dark:text-neutral-400">
            <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.8} />
            <span>Verifying...</span>
          </div>
        )}

        {/* Stage A: Email & Password */}
        {!processing && !isLockedOut && stage === 'a' && (
          <form onSubmit={handleStageA} className="mt-6 space-y-4">
            <div>
              <label className={labelCls}>Email</label>
              <input
                type="email"
                required
                autoComplete="off"
                spellCheck={false}
                value={primaryEmail}
                onChange={(e) => setPrimaryEmail(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>Password</label>
              <div className="relative mt-1.5">
                <input
                  type={showPrimaryPw ? 'text' : 'password'}
                  required
                  autoComplete="off"
                  value={primaryPassword}
                  onChange={(e) => setPrimaryPassword(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 bg-white py-2.5 pr-10 pl-3.5 font-mono text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-50 dark:focus:border-neutral-300"
                />
                <button
                  type="button"
                  onClick={() => setShowPrimaryPw((v) => !v)}
                  aria-label="Toggle password"
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-neutral-500 hover:text-neutral-950 dark:hover:text-neutral-50"
                >
                  {showPrimaryPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {mode === 'setup' && (
              <div>
                <label className={labelCls}>Confirm password</label>
                <input
                  type={showPrimaryPw ? 'text' : 'password'}
                  required
                  autoComplete="off"
                  value={primaryPasswordConfirm}
                  onChange={(e) => setPrimaryPasswordConfirm(e.target.value)}
                  className={inputCls}
                />
              </div>
            )}

            <button type="submit" className={btnCls}>
              Continue
            </button>

            {mode === 'setup' && (
              <div className="border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportVault}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 font-mono text-xs text-neutral-600 transition-colors hover:border-neutral-400 hover:text-neutral-950 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:border-neutral-600 dark:hover:text-neutral-50"
                >
                  <Upload className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Import vault</span>
                </button>
              </div>
            )}
          </form>
        )}

        {/* Stage B: 2FA Authenticator */}
        {!processing && !isLockedOut && stage === 'b' && (
          <form onSubmit={handleStageB} className="mt-6 space-y-4">
            {mode === 'setup' && setupQrDataUrl && (
              <div className="flex flex-col items-center space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                <img
                  src={setupQrDataUrl}
                  alt="Authenticator QR"
                  className="h-44 w-44 rounded-lg border border-neutral-200 bg-white p-1.5"
                />
                <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-neutral-800 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200">
                  <span className="truncate select-all">{setupTotpSecret}</span>
                  <button
                    type="button"
                    onClick={handleCopyTotpSecret}
                    aria-label="Copy key"
                    className="shrink-0 p-1 text-neutral-500 hover:text-neutral-950 dark:hover:text-neutral-50"
                  >
                    {copiedSecret ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className={labelCls}>Authenticator code</label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-center font-mono text-base tracking-[0.35em] text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-50 dark:focus:border-neutral-300"
              />
            </div>

            <button type="submit" className={btnCls}>
              Verify
            </button>
          </form>
        )}

        {/* Stage C: Security Question */}
        {!processing && !isLockedOut && stage === 'c' && (
          <form onSubmit={handleStageC} className="mt-6 space-y-4">
            {mode === 'setup' ? (
              <div>
                <label className={labelCls}>Question</label>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  value={setupQuestion}
                  onChange={(e) => setSetupQuestion(e.target.value)}
                  className={inputCls}
                />
              </div>
            ) : (
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 font-mono text-xs text-neutral-900 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100">
                {decryptedQuestion}
              </div>
            )}

            <div>
              <label className={labelCls}>Answer</label>
              <input
                type="password"
                required
                autoComplete="off"
                value={securityAnswer}
                onChange={(e) => setSecurityAnswer(e.target.value)}
                className={inputCls}
              />
            </div>

            <button type="submit" className={btnCls}>
              Continue
            </button>
          </form>
        )}

        {/* Stage D: Alternate Login */}
        {!processing && !isLockedOut && stage === 'd' && (
          <form onSubmit={handleStageD} className="mt-6 space-y-4">
            <div>
              <label className={labelCls}>Login</label>
              <input
                type="text"
                required
                autoComplete="off"
                spellCheck={false}
                value={secondaryLogin}
                onChange={(e) => setSecondaryLogin(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>Password</label>
              <div className="relative mt-1.5">
                <input
                  type={showSecondaryPw ? 'text' : 'password'}
                  required
                  autoComplete="off"
                  value={secondaryPassword}
                  onChange={(e) => setSecondaryPassword(e.target.value)}
                  className="w-full rounded-lg border border-neutral-200 bg-white py-2.5 pr-10 pl-3.5 font-mono text-xs text-neutral-950 focus:border-neutral-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-50 dark:focus:border-neutral-300"
                />
                <button
                  type="button"
                  onClick={() => setShowSecondaryPw((v) => !v)}
                  aria-label="Toggle password"
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-neutral-500 hover:text-neutral-950 dark:hover:text-neutral-50"
                >
                  {showSecondaryPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {mode === 'setup' && (
              <div>
                <label className={labelCls}>Confirm password</label>
                <input
                  type={showSecondaryPw ? 'text' : 'password'}
                  required
                  autoComplete="off"
                  value={secondaryPasswordConfirm}
                  onChange={(e) => setSecondaryPasswordConfirm(e.target.value)}
                  className={inputCls}
                />
              </div>
            )}

            <button type="submit" className={btnCls}>
              Sign in
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
