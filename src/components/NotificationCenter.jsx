import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CalendarDays,
  Check,
  CheckCheck,
  Copy,
  Download,
  Gavel,
  Lock,
  MessageSquare,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react'
import { formatNumber } from '../utils/dateUtils.js'

export function NotificationCenter({
  alerts,
  unreadCount,
  prefs,
  onChangePrefs,
  phoneStatus,
  onEnablePhone,
  onRefreshPhoneStatus,
  onOpenNotificationSettings,
  onSendTestNotification,
  onMarkAlertRead,
  onMarkAllRead,
  onSelectAlertCase,
  onSelectChatNotification,
  pwaInstall,
  onNotify,
}) {
  const [open, setOpen] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showIOSGuide, setShowIOSGuide] = useState(false)
  const [settingsGuidance, setSettingsGuidance] = useState(null)
  const [copiedUrl, setCopiedUrl] = useState(false)
  const [requesting, setRequesting] = useState(false)
  const popoverRef = useRef(null)

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && open) {
        setOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    function handleOutsideClick(event) {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [open])

  const phoneGranted = phoneStatus.permission === 'granted'
  const phoneActive = phoneGranted && prefs.phoneEnabled

  useEffect(() => {
    if (phoneGranted) {
      setSettingsGuidance(null)
    }
  }, [phoneGranted])

  async function handleEnableClick() {
    setRequesting(true)
    try {
      await onEnablePhone()
    } finally {
      setRequesting(false)
    }
  }

  async function handleOpenSettingsClick() {
    if (!onOpenNotificationSettings) {
      await handleEnableClick()
      return
    }
    setRequesting(true)
    try {
      const result = await onOpenNotificationSettings()
      if (result?.status === 'granted') {
        setSettingsGuidance(null)
      } else if (result?.guidance) {
        setSettingsGuidance(result.guidance)
      }
    } finally {
      setRequesting(false)
    }
  }

  async function handleCopySettingsUrl(url) {
    if (!url) return
    try {
      await navigator.clipboard?.writeText(url)
      setCopiedUrl(true)
      onNotify?.('تم نسخ الرابط؛ الصقه في شريط العنوان لفتح إعدادات الإشعارات')
      window.setTimeout(() => setCopiedUrl(false), 2500)
    } catch {
      onNotify?.(`انسخ الرابط يدوياً: ${url}`)
    }
  }

  return (
    <div className="notification-wrap" ref={popoverRef}>
      <button
        type="button"
        className={`icon-button notification-button ${phoneActive ? 'has-phone-active' : ''}`}
        aria-label={`التنبيهات (${unreadCount})`}
        aria-expanded={open}
        title="التنبيهات وإشعارات الهاتف"
        onClick={() => {
          const next = !open
          setOpen(next)
          if (next && onRefreshPhoneStatus) onRefreshPhoneStatus()
        }}
      >
        {phoneActive ? <BellRing size={17} /> : <Bell size={17} />}
        {unreadCount > 0 && <span className="notif-count">{formatNumber(unreadCount)}</span>}
        {phoneActive && <i className="phone-active-dot" aria-hidden="true" />}
      </button>

      {open && (
        <div className="notifications-popover" role="region" aria-label="مركز التنبيهات وإشعارات الهاتف">
          <div className="notifications-head">
            <div className="notifications-head-title">
              <strong>التنبيهات ({formatNumber(unreadCount)})</strong>
              <small>{phoneActive ? 'إشعارات الهاتف مفعّلة' : 'إشعارات الهاتف غير مفعّلة'}</small>
            </div>
            <div className="notifications-head-actions">
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="icon-button"
                  title="تحديد الكل كمقروء"
                  aria-label="تحديد الكل كمقروء"
                  onClick={onMarkAllRead}
                >
                  <CheckCheck size={15} />
                </button>
              )}
              <button
                type="button"
                className={`icon-button ${showSettings ? 'active-tool-btn' : ''}`}
                title="إعدادات إشعارات الهاتف"
                aria-label="إعدادات إشعارات الهاتف"
                aria-expanded={showSettings}
                onClick={() => setShowSettings((v) => !v)}
              >
                <SlidersHorizontal size={15} />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="إغلاق التنبيهات"
                onClick={() => setOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div className={`phone-notif-card ${phoneActive ? 'is-active' : ''}`}>
            <div className="phone-notif-status">
              <span className="phone-notif-icon">
                {phoneStatus.permission === 'denied' ? <BellOff size={16} /> : <Smartphone size={16} />}
              </span>
              <div>
                <strong>
                  {phoneActive
                    ? 'إشعارات الهاتف مفعّلة'
                    : phoneGranted
                      ? 'إشعارات الهاتف متوقفة مؤقتاً'
                      : phoneStatus.needsHomeScreenForIOS
                        ? 'ثبّت التطبيق لتفعيل إشعارات آيفون'
                        : phoneStatus.permission === 'denied'
                          ? 'تم حظر الإشعارات في المتصفح'
                          : 'فعّل إشعارات الهاتف'}
                </strong>
                <span>
                  {phoneActive
                    ? 'ستصلك إشعارات الجلسات والقضايا العاجلة على جهازك تلقائياً.'
                    : phoneGranted
                      ? 'الإذن ممنوح في الجهاز؛ أعد تشغيل الإشعارات لاستقبال التنبيهات.'
                      : phoneStatus.needsHomeScreenForIOS
                        ? 'في نظام iOS يتطلب وصول الإشعارات إضافة النظام للشاشة الرئيسية.'
                        : phoneStatus.permission === 'denied'
                          ? 'اسمح بالإشعارات من إعدادات الموقع في المتصفح ثم أعد المحاولة.'
                          : 'استقبل تنبيهات الجلسات اليومية والمواعيد مباشرة على هاتفك.'}
                </span>
              </div>
            </div>

            <div className="phone-notif-actions">
              {!phoneGranted && !phoneStatus.needsHomeScreenForIOS && phoneStatus.supported && phoneStatus.permission !== 'denied' && (
                <button
                  type="button"
                  className="button-primary"
                  disabled={requesting}
                  onClick={handleEnableClick}
                >
                  <BellRing size={14} />{requesting ? 'جارٍ التفعيل...' : 'تفعيل إشعارات الهاتف'}
                </button>
              )}

              {phoneStatus.permission === 'denied' && (
                <button
                  type="button"
                  className="button-secondary"
                  disabled={requesting}
                  onClick={handleOpenSettingsClick}
                >
                  <Settings size={14} />{requesting ? 'جارٍ الفحص...' : 'تحديث الإذن / فتح الإعدادات'}
                </button>
              )}

              {phoneGranted && !prefs.phoneEnabled && (
                <button
                  type="button"
                  className="button-primary"
                  onClick={() => onChangePrefs({ ...prefs, phoneEnabled: true })}
                >
                  <BellRing size={14} />تشغيل الإشعارات
                </button>
              )}

              {phoneActive && (
                <button
                  type="button"
                  className="button-secondary"
                  onClick={onSendTestNotification}
                >
                  <Bell size={14} />إرسال إشعار تجريبي
                </button>
              )}

              {pwaInstall?.isInstallable && !pwaInstall?.isInstalled && (
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => pwaInstall.install()}
                >
                  <Download size={14} />تثبيت على الهاتف
                </button>
              )}

              {pwaInstall?.isIOS && !pwaInstall?.isInstalled && (
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => setShowIOSGuide((v) => !v)}
                >
                  <Download size={14} />طريقة التثبيت على آيفون
                </button>
              )}
            </div>

            {settingsGuidance && !phoneGranted && (
              <div className="notif-settings-guide" role="region" aria-label={settingsGuidance.title}>
                <div className="notif-guide-head">
                  <strong>{settingsGuidance.title}</strong>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="إغلاق إرشادات الإعدادات"
                    onClick={() => setSettingsGuidance(null)}
                  >
                    <X size={13} />
                  </button>
                </div>
                <ol className="notif-guide-steps">
                  {settingsGuidance.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                {settingsGuidance.settingsUrl && (
                  <div className="notif-guide-url-box">
                    <code dir="ltr">{settingsGuidance.settingsUrl}</code>
                    <button
                      type="button"
                      className="button-secondary"
                      onClick={() => handleCopySettingsUrl(settingsGuidance.settingsUrl)}
                    >
                      {copiedUrl ? <Check size={13} /> : <Copy size={13} />}
                      {copiedUrl ? 'تم النسخ' : 'نسخ الرابط'}
                    </button>
                  </div>
                )}
                <div className="notif-guide-actions">
                  <button
                    type="button"
                    className="button-primary"
                    disabled={requesting}
                    onClick={handleOpenSettingsClick}
                  >
                    <RefreshCw size={13} />إعادة فحص الإذن بعد التفعيل
                  </button>
                </div>
              </div>
            )}

            {showIOSGuide && (
              <div className="ios-install-guide">
                <strong>تثبيت التطبيق وتفعيل الإشعارات على iPhone:</strong>
                <span>1. اضغط على زر المشاركة في شريط Safari.</span>
                <span>2. اختر «إضافة إلى الشاشة الرئيسية»، ثم افتح التطبيق وفعّل الإشعارات.</span>
              </div>
            )}
          </div>

          {showSettings && (
            <div className="notif-prefs-panel" aria-label="تفضيلات التنبيهات وإشعارات الهاتف">
              <label className="notif-pref-select">
                <span>التذكير المسبق قبل الجلسة</span>
                <select
                  value={prefs.remindDaysBefore}
                  onChange={(event) => onChangePrefs({ ...prefs, remindDaysBefore: Number(event.target.value) })}
                >
                  <option value={0}>في نفس يوم الجلسة فقط</option>
                  <option value={1}>قبل الجلسة بيوم واحد</option>
                  <option value={2}>قبل الجلسة بيومين</option>
                  <option value={3}>قبل الجلسة بـ 3 أيام</option>
                </select>
              </label>

              <div className="notif-prefs-checks">
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.phoneEnabled}
                    onChange={(event) => onChangePrefs({ ...prefs, phoneEnabled: event.target.checked })}
                  />
                  <span>تشغيل إشعارات الهاتف</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.notifySessions}
                    onChange={(event) => onChangePrefs({ ...prefs, notifySessions: event.target.checked })}
                  />
                  <span>تنبيهات الجلسات اليومية والقادمة</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.notifyJudgments}
                    onChange={(event) => onChangePrefs({ ...prefs, notifyJudgments: event.target.checked })}
                  />
                  <span>القضايا المحجوزة للحكم</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.notifyUrgent}
                    onChange={(event) => onChangePrefs({ ...prefs, notifyUrgent: event.target.checked })}
                  />
                  <span>القضايا العاجلة</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.notifyUpdates}
                    onChange={(event) => onChangePrefs({ ...prefs, notifyUpdates: event.target.checked })}
                  />
                  <span>إشعار فوري عند القيد والتعديل</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.notifyPublicChat}
                    onChange={(event) => onChangePrefs({ ...prefs, notifyPublicChat: event.target.checked })}
                  />
                  <span>إشعارات الدردشة العامة</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.notifyPrivateChat}
                    onChange={(event) => onChangePrefs({ ...prefs, notifyPrivateChat: event.target.checked })}
                  />
                  <span>إشعارات الدردشة الخاصة</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.notifyWorkspaceSync}
                    onChange={(event) => onChangePrefs({ ...prefs, notifyWorkspaceSync: event.target.checked })}
                  />
                  <span>تزامن تنبيهات المستخدمين</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.vibrate}
                    onChange={(event) => onChangePrefs({ ...prefs, vibrate: event.target.checked })}
                  />
                  <span>اهتزاز الهاتف مع التنبيه</span>
                </label>
              </div>

              <button
                type="button"
                className="button-secondary notif-device-settings-btn"
                disabled={requesting}
                onClick={handleOpenSettingsClick}
              >
                <Settings size={14} />إعدادات إشعارات الهاتف / المتصفح
              </button>
            </div>
          )}

          {alerts.length === 0 ? (
            <p className="notifications-empty">لا توجد تنبيهات نشطة ضمن تفضيلاتك الحالية.</p>
          ) : (
            <div className="notifications-list">
              {alerts.map((alert) => (
                <div key={alert.id} className={`notification-row ${alert.read ? 'is-read' : 'is-unread'}`}>
                  <button
                    type="button"
                    className="notification-item"
                    onClick={() => {
                      onMarkAlertRead(alert.id, alert.source)
                      setOpen(false)
                      if (alert.chatRoomType) {
                        onSelectChatNotification?.({
                          roomType: alert.chatRoomType,
                          peerId: alert.chatPeerId,
                        })
                      } else if (alert.caseId) {
                        onSelectAlertCase?.(alert.caseId)
                      }
                    }}
                  >
                    <span className={`notif-type ${alert.type}`}>
                      {alert.type === 'session'
                        ? <CalendarDays size={14} />
                        : alert.type === 'urgent'
                          ? <AlertTriangle size={14} />
                          : alert.type === 'chat-private'
                            ? <Lock size={14} />
                            : alert.type === 'chat-public'
                              ? <MessageSquare size={14} />
                              : alert.type === 'workspace'
                                ? <RefreshCw size={14} />
                                : <Gavel size={14} />}
                    </span>
                    <div>
                      <strong>{alert.title}</strong>
                      <span>{alert.detail}</span>
                    </div>
                  </button>
                  {!alert.read && (
                    <button
                      type="button"
                      className="icon-button notif-mark-read"
                      title="تحديد كمقروء"
                      aria-label={`تحديد ${alert.title} كمقروء`}
                      onClick={() => onMarkAlertRead(alert.id, alert.source)}
                    >
                      <Check size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
