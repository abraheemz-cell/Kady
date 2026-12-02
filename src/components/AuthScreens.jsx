import { useState } from 'react'
import {
  ArrowDownToLine,
  CalendarClock,
  Check,
  Eye,
  EyeOff,
  FolderLock,
  Gavel,
  HardDrive,
  KeyRound,
  LogIn,
  RefreshCw,
  Scale,
  Server,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { getLocalValue, removeLocalValue, setLocalValue } from '../localDatabase.js'
import { signInWithGoogle } from '../lib/firebase.js'

const REMEMBERED_USER_KEY = 'qadaa-remembered-username'

const IDENTITY_HIGHLIGHTS = [
  {
    icon: Scale,
    title: 'سجل قضايا متكامل',
    detail: 'قيد الدعاوى، متابعة المسار الإجرائي، وإدارة الحقول المخصصة.',
  },
  {
    icon: CalendarClock,
    title: 'أجندة جلسات وتنبيهات',
    detail: 'تنبيهات يومية ومسبقة للجلسات وإشعارات فورية على الهاتف.',
  },
  {
    icon: FolderLock,
    title: 'صلاحيات دقيقة وحفظ آمن',
    detail: 'تحكم كامل في أدوار المستخدمين وتتبع حيازة الملفات والتقارير.',
  },
]

export function FirstAdminSetup({ onCreate, onGoogleLogin, localMode, serverEndpoint, onConfigureEndpoint }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const passwordsMatch = confirmation.length > 0 && password === confirmation

  async function submit(event) {
    event.preventDefault()
    const normalizedUsername = username.trim()
    if (normalizedUsername.length < 3) {
      setError('يجب أن يكون اسم المستخدم 3 أحرف على الأقل.')
      return
    }
    if (password.length < 4) {
      setError('يجب أن تتكون كلمة المرور من 4 أحرف على الأقل.')
      return
    }
    if (password !== confirmation) {
      setError('كلمتا المرور غير متطابقتين.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      await onCreate(normalizedUsername, password)
    } catch (setupError) {
      setError(setupError.message || 'تعذر إنشاء حساب المدير.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-screen" dir="rtl">
      <section className="login-identity">
        <div className="login-identity-pattern" aria-hidden="true" />
        <div className="login-identity-inner">
          <div className="login-brand">
            <span className="login-brand-mark"><Gavel size={22} /></span>
            <div>
              <strong>نظام القضايا</strong>
              <small>إدارة أعمال المحاكم والملفات</small>
            </div>
          </div>

          <div className="login-identity-copy">
            <p className="login-court-kicker">الجمهورية اليمنية · السلطة القضائية</p>
            <h1>تهيئة<br /><em>النظام لأول مرة</em></h1>
            <p className="login-lead">
              {localMode
                ? 'أنشئ حساب المدير المحلي لإدارة القضايا والجلسات وصلاحيات المستخدمين على هذا الجهاز.'
                : 'أنشئ حساب المدير الأساسي على الخادم لإدارة المستخدمين والبيانات بصورة موحدة.'}
            </p>

            <ul className="login-highlights">
              {IDENTITY_HIGHLIGHTS.map((item) => {
                const Icon = item.icon
                return (
                  <li key={item.title}>
                    <span className="login-highlight-icon"><Icon size={16} /></span>
                    <div>
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="login-identity-footer">
            <span>{localMode ? 'التشغيل المحلي (بدون إنترنت)' : 'متصل بخادم المحكمة'}</span>
            <span className="tabular-nums">نسخة 1.0</span>
          </div>
        </div>
      </section>

      <section className="login-form-area">
        <div className="login-card">
          <div className="login-mobile-brand">
            <span className="login-brand-mark"><Gavel size={20} /></span>
            <div>
              <strong>نظام القضايا</strong>
              <small>الجمهورية اليمنية · إدارة المحاكم</small>
            </div>
          </div>

          <form className="login-form" onSubmit={submit}>
            <div className="login-form-heading">
              <span className="login-form-kicker">الإعداد الأولي</span>
              <h2>إنشاء حساب المدير</h2>
              <p>{localMode ? 'يُحفظ هذا الحساب محلياً بصلاحية إدارة كاملة.' : 'تظهر هذه النافذة مرة واحدة فقط عند تشغيل النظام لأول مرة.'}</p>
            </div>

            <div className="login-role-note">
              <ShieldCheck size={16} />
              <span>سيكون لهذا الحساب صلاحية إدارة القضايا والمستخدمين والإعدادات.</span>
            </div>

            <div className="login-field">
              <label className="login-input-label" htmlFor="admin-username">اسم المستخدم</label>
              <div className="login-input-wrap">
                <UserRound size={17} />
                <input
                  id="admin-username"
                  autoComplete="username"
                  autoCapitalize="none"
                  value={username}
                  onChange={(event) => { setUsername(event.target.value); setError('') }}
                  placeholder="مثال: court.admin"
                  required
                />
              </div>
            </div>

            <div className="login-field">
              <label className="login-input-label" htmlFor="admin-password">كلمة المرور</label>
              <div className="login-input-wrap">
                <KeyRound size={17} />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => { setPassword(event.target.value); setError('') }}
                  placeholder="4 أحرف على الأقل"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={showPassword ? 'إخفاء كلمات المرور' : 'إظهار كلمات المرور'}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  <span>{showPassword ? 'إخفاء' : 'إظهار'}</span>
                </button>
              </div>
            </div>

            <div className="login-field">
              <div className="login-label-row">
                <label className="login-input-label" htmlFor="admin-password-confirm">تأكيد كلمة المرور</label>
                {passwordsMatch && (
                  <span className="password-match-ok"><Check size={13} />متطابقة</span>
                )}
              </div>
              <div className="login-input-wrap">
                <KeyRound size={17} />
                <input
                  id="admin-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(event) => { setConfirmation(event.target.value); setError('') }}
                  placeholder="أعد إدخال كلمة المرور"
                  required
                />
              </div>
            </div>

            {error && <p className="login-error" role="alert">{error}</p>}

            <button type="submit" className="login-submit" disabled={submitting}>
              <span>{submitting ? 'جارٍ إنشاء الحساب...' : 'إنشاء المدير والدخول'}</span>
              {submitting ? <RefreshCw size={17} className="spin" /> : <ShieldCheck size={17} />}
            </button>

            {onGoogleLogin && (
              <>
                <div className="login-divider"><span>أو المتابعة السريعة</span></div>
                <button
                  type="button"
                  className="login-google-btn"
                  disabled={submitting}
                  onClick={async () => {
                    try {
                      setSubmitting(true)
                      setError('')
                      const { token } = await signInWithGoogle()
                      await onGoogleLogin(token)
                    } catch (err) {
                      setError(err.message || 'تعذر تسجيل الدخول بحساب Google.')
                    } finally {
                      setSubmitting(false)
                    }
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                  <span>الدخول المشترك بحساب Google كأول مدير</span>
                </button>
              </>
            )}

            <PreLoginEndpointToggle serverEndpoint={serverEndpoint} onConfigureEndpoint={onConfigureEndpoint} />
          </form>
        </div>
        <div className="login-form-footer">مساحة عمل المحكمة · نظام إدارة القضايا والجلسات</div>
      </section>
    </main>
  )
}

export function LoginScreen({ onLogin, onGoogleLogin, authError, hasLegacyData, onExportLegacy, localMode, serverEndpoint, onConfigureEndpoint }) {
  const [username, setUsername] = useState(() => getLocalValue(REMEMBERED_USER_KEY) || '')
  const [rememberUsername, setRememberUsername] = useState(() => Boolean(getLocalValue(REMEMBERED_USER_KEY)))
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const cleanUsername = username.trim()
    if (!cleanUsername || !password.trim()) {
      setError('أدخل اسم المستخدم وكلمة المرور للمتابعة.')
      return
    }
    if (rememberUsername) {
      setLocalValue(REMEMBERED_USER_KEY, cleanUsername)
    } else {
      removeLocalValue(REMEMBERED_USER_KEY)
    }
    setSubmitting(true)
    setError('')
    try {
      await onLogin(cleanUsername, password)
    } catch (loginError) {
      setError(loginError.message || 'تعذر تسجيل الدخول.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-screen" dir="rtl">
      <section className="login-identity">
        <div className="login-identity-pattern" aria-hidden="true" />
        <div className="login-identity-inner">
          <div className="login-brand">
            <span className="login-brand-mark"><Gavel size={22} /></span>
            <div>
              <strong>نظام القضايا</strong>
              <small>إدارة أعمال المحاكم والملفات</small>
            </div>
          </div>

          <div className="login-identity-copy">
            <p className="login-court-kicker">الجمهورية اليمنية · السلطة القضائية</p>
            <h1>مساحة عمل<br /><em>المحكمة</em></h1>
            <p className="login-lead">متابعة منظمة لسجل القضايا وجدول الجلسات وحركة الملفات والتقارير.</p>

            <ul className="login-highlights">
              {IDENTITY_HIGHLIGHTS.map((item) => {
                const Icon = item.icon
                return (
                  <li key={item.title}>
                    <span className="login-highlight-icon"><Icon size={16} /></span>
                    <div>
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="login-identity-footer">
            <span>{localMode ? 'قاعدة البيانات المحلية' : 'خادم المحكمة المتصل'}</span>
            <span className="tabular-nums">نسخة 1.0</span>
          </div>
        </div>
      </section>

      <section className="login-form-area">
        <div className="login-card">
          <div className="login-mobile-brand">
            <span className="login-brand-mark"><Gavel size={20} /></span>
            <div>
              <strong>نظام القضايا</strong>
              <small>الجمهورية اليمنية · إدارة المحاكم</small>
            </div>
          </div>

          <form className="login-form" onSubmit={submit}>
            <div className="login-form-heading">
              <span className="login-form-kicker">بوابة الدخول الآمن</span>
              <h2>تسجيل الدخول</h2>
              <p>أدخل بيانات حساب المحكمة للوصول إلى مساحة عملك.</p>
            </div>

            <div className="login-field">
              <label className="login-input-label" htmlFor="login-username">اسم المستخدم</label>
              <div className="login-input-wrap">
                <UserRound size={17} />
                <input
                  id="login-username"
                  autoComplete="username"
                  autoCapitalize="none"
                  value={username}
                  onChange={(event) => { setUsername(event.target.value); setError('') }}
                  placeholder="أدخل اسم المستخدم"
                  required
                />
              </div>
            </div>

            <div className="login-field">
              <label className="login-input-label" htmlFor="login-password">كلمة المرور</label>
              <div className="login-input-wrap">
                <KeyRound size={17} />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => { setPassword(event.target.value); setError('') }}
                  placeholder="أدخل كلمة المرور"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  <span>{showPassword ? 'إخفاء' : 'إظهار'}</span>
                </button>
              </div>
            </div>

            <label className="login-remember-row">
              <input
                type="checkbox"
                checked={rememberUsername}
                onChange={(event) => {
                  const checked = event.target.checked
                  setRememberUsername(checked)
                  if (!checked) removeLocalValue(REMEMBERED_USER_KEY)
                }}
              />
              <span>تذكّر اسم المستخدم على هذا الجهاز</span>
            </label>

            {(error || authError) && <p className="login-error" role="alert">{error || authError}</p>}

            <button type="submit" className="login-submit" disabled={submitting}>
              <span>{submitting ? 'جارٍ التحقق...' : 'الدخول إلى النظام'}</span>
              {submitting ? <RefreshCw size={17} className="spin" /> : <LogIn size={17} />}
            </button>

            {onGoogleLogin && (
              <>
                <div className="login-divider"><span>أو</span></div>
                <button
                  type="button"
                  className="login-google-btn"
                  disabled={submitting}
                  onClick={async () => {
                    try {
                      setSubmitting(true)
                      setError('')
                      const { token } = await signInWithGoogle()
                      await onGoogleLogin(token)
                    } catch (err) {
                      setError(err.message || 'تعذر تسجيل الدخول بحساب Google.')
                    } finally {
                      setSubmitting(false)
                    }
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                  <span>تسجيل الدخول المشترك بحساب Google</span>
                </button>
              </>
            )}

            <div className="login-demo-note">
              {localMode ? <HardDrive size={15} /> : <ShieldCheck size={15} />}
              <span>
                {localMode
                  ? 'يعمل بالوضع المحلي وتُحفظ البيانات على هذا الجهاز بأمان.'
                  : 'يتم التحقق من بياناتك وصلاحيتك لدى خادم المحكمة.'}
              </span>
            </div>

            {hasLegacyData && (
              <div className="legacy-export-control">
                <span>توجد بيانات محفوظة على هذا الجهاز.</span>
                <button type="button" className="button-secondary" onClick={onExportLegacy}>
                  <ArrowDownToLine size={14} />تنزيل نسخة احتياطية
                </button>
              </div>
            )}

            <PreLoginEndpointToggle serverEndpoint={serverEndpoint} onConfigureEndpoint={onConfigureEndpoint} />
          </form>
        </div>
        <div className="login-form-footer">مساحة عمل المحكمة · نظام إدارة القضايا والجلسات</div>
      </section>
    </main>
  )
}

function PreLoginEndpointToggle({ serverEndpoint, onConfigureEndpoint }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(serverEndpoint || '')
  const [endpointError, setEndpointError] = useState('')

  if (!onConfigureEndpoint) return null

  async function applyEndpoint() {
    setEndpointError('')
    try {
      await onConfigureEndpoint(value, true)
    } catch (err) {
      setEndpointError(err.message || 'تعذر حفظ عنوان الخادم.')
    }
  }

  return (
    <div className="prelogin-endpoint">
      <button type="button" className="text-button subtle-link" onClick={() => setOpen((v) => !v)}>
        <Server size={14} />
        {open ? 'إخفاء إعدادات الخادم' : 'الربط بخادم خارجي / تغيير وضع التخزين'}
      </button>
      {open && (
        <div className="prelogin-endpoint-box">
          <label htmlFor="prelogin-endpoint-input">عنوان API للخادم (اتركه فارغاً للوضع المحلي)</label>
          <div className="prelogin-endpoint-row">
            <input
              id="prelogin-endpoint-input"
              type="text"
              dir="ltr"
              value={value}
              onChange={(event) => { setValue(event.target.value); setEndpointError('') }}
              placeholder="https://server.example/api"
            />
            <button type="button" className="button-secondary" onClick={applyEndpoint}>تطبيق</button>
          </div>
          {endpointError && <p className="login-error" role="alert">{endpointError}</p>}
        </div>
      )}
    </div>
  )
}
