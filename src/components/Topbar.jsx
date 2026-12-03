import { useEffect, useRef } from 'react'
import { Cloud, CloudOff, Gavel, HardDrive, LogOut, Printer, RefreshCw, Search, ShieldCheck, X } from 'lucide-react'
import { NotificationCenter } from './NotificationCenter.jsx'

export function Topbar({
  pageTitle,
  activeCourt,
  search,
  onSearchChange,
  onSubmitSearch,
  syncStatus,
  onPrint,
  alerts,
  unreadCount,
  notificationPrefs,
  onChangeNotificationPrefs,
  phoneNotificationStatus,
  onEnablePhoneNotifications,
  onRefreshPhoneStatus,
  onOpenNotificationSettings,
  onSendTestNotification,
  onMarkAlertRead,
  onMarkAllAlertsRead,
  onSelectAlertCase,
  onSelectChatNotification,
  pwaInstall,
  onNotify,
  roleLabel,
  onLogout,
}) {
  const searchRef = useRef(null)

  useEffect(() => {
    function handleKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const syncText = syncStatus === 'local'
    ? 'تخزين محلي'
    : syncStatus === 'synced'
      ? 'متصل'
      : syncStatus === 'syncing' || syncStatus === 'checking'
        ? 'مزامنة'
        : syncStatus === 'conflict'
          ? 'تعارض'
          : 'غير متصل'

  return (
    <header className="topbar">
      <div className="mobile-brand">
        <div className="brand-mark"><Gavel size={19} /></div>
        <div className="mobile-brand-text">
          <strong>نظام القضايا</strong>
          <span>{pageTitle}</span>
        </div>
      </div>

      <div className="top-context">
        <span>الجمهورية اليمنية</span>
        <span className="context-divider">/</span>
        <span>{activeCourt}</span>
        <span className="context-divider">/</span>
        <strong>{pageTitle}</strong>
      </div>

      <div className="top-actions">
        <button
          type="button"
          className="icon-button mobile-search-trigger"
          aria-label="البحث في القضايا"
          title="البحث في القضايا"
          onClick={onSubmitSearch}
        >
          <Search size={17} />
        </button>

        <form
          className="global-search-form"
          onSubmit={(event) => {
            event.preventDefault()
            onSubmitSearch()
          }}
        >
          <label className="global-search">
            <Search size={16} />
            <input
              ref={searchRef}
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="ابحث برقم القضية أو الاسم..."
              aria-label="بحث سريع في القضايا"
            />
            {search ? (
              <button
                type="button"
                className="clear-search-btn"
                aria-label="مسح البحث"
                onClick={() => onSearchChange('')}
              >
                <X size={13} />
              </button>
            ) : (
              <kbd dir="ltr">Ctrl K</kbd>
            )}
          </label>
        </form>

        <span className={`sync-indicator sync-${syncStatus}`} title={`حالة التخزين: ${syncText}`} aria-live="polite">
          {syncStatus === 'local'
            ? <HardDrive size={15} />
            : syncStatus === 'offline' || syncStatus === 'conflict'
              ? <CloudOff size={15} />
              : syncStatus === 'syncing' || syncStatus === 'checking'
                ? <RefreshCw size={15} className="spin" />
                : <Cloud size={15} />}
          <span>{syncText}</span>
        </span>

        <button
          type="button"
          className="print-action"
          onClick={onPrint}
          aria-label="طباعة الصفحة الحالية"
          title="طباعة الصفحة الحالية أو حفظها PDF"
        >
          <Printer size={16} />
          <span>طباعة</span>
        </button>

        <NotificationCenter
          alerts={alerts}
          unreadCount={unreadCount}
          prefs={notificationPrefs}
          onChangePrefs={onChangeNotificationPrefs}
          phoneStatus={phoneNotificationStatus}
          onEnablePhone={onEnablePhoneNotifications}
          onRefreshPhoneStatus={onRefreshPhoneStatus}
          onOpenNotificationSettings={onOpenNotificationSettings}
          onSendTestNotification={onSendTestNotification}
          onMarkAlertRead={onMarkAlertRead}
          onMarkAllRead={onMarkAllAlertsRead}
          onSelectAlertCase={onSelectAlertCase}
          onSelectChatNotification={onSelectChatNotification}
          pwaInstall={pwaInstall}
          onNotify={onNotify}
        />

        <span className="role-tag"><ShieldCheck size={14} />{roleLabel}</span>

        <button
          type="button"
          className="header-logout"
          aria-label="تسجيل الخروج"
          title="تسجيل الخروج"
          onClick={onLogout}
        >
          <LogOut size={16} />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </header>
  )
}
