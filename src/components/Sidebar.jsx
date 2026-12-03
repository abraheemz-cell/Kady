import { useState } from 'react'
import {
  Activity,
  BriefcaseBusiness,
  CalendarDays,
  ChevronDown,
  FileArchive,
  Gavel,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  Settings2,
  ShieldCheck,
  X,
} from 'lucide-react'
import { formatNumber, getTodayIso } from '../utils/dateUtils.js'
import { scopeByCourt } from '../utils/caseLogic.js'

const NAV_ITEMS = [
  { id: 'dashboard', label: 'القائمة الرئيسية', icon: LayoutDashboard },
  { id: 'cases', label: 'القضايا', icon: BriefcaseBusiness },
  { id: 'sessions', label: 'الجلسات', icon: CalendarDays },
  { id: 'locations', label: 'حركة الملفات', icon: FileArchive },
  { id: 'chat', label: 'الدردشة', icon: MessageSquare },
  { id: 'reports', label: 'التقارير', icon: Activity },
]

export function Sidebar({
  activePage,
  onNavigate,
  cases,
  sessions,
  courts,
  activeCourt,
  onChangeCourt,
  canViewReports,
  canOpenControlPanel,
  unreadChatCount = 0,
  roleLabel,
  currentUser,
  onLogout,
}) {
  const [moreOpen, setMoreOpen] = useState(false)
  const scopedCases = scopeByCourt(cases, activeCourt)
  const scopedSessions = scopeByCourt(sessions, activeCourt)
  const todayIso = getTodayIso()
  const todaySessionsCount = scopedSessions.filter((s) => s.date === todayIso && s.status !== 'ملغاة').length
  const followUpCount = scopedCases.filter((item) => item.status === 'للحكم' || item.status === 'مؤجلة').length

  const displayName = currentUser?.username || roleLabel
  const avatarChar = displayName.slice(0, 1).toUpperCase()

  const courtOptions = ['جميع المحاكم', ...new Set([...courts, ...cases.map((c) => c.court).filter(Boolean)])]
  const visibleNavItems = NAV_ITEMS.filter((item) => item.id !== 'reports' || canViewReports)

  const mobilePrimaryIds = ['dashboard', 'cases', 'sessions', 'chat']
  const mobileSecondaryActive = activePage === 'locations' || activePage === 'reports' || activePage === 'settings'

  return (
    <>
      <aside className="sidebar" aria-label="القائمة الجانبية">
        <div className="brand-lockup">
          <div className="brand-mark"><Gavel size={22} strokeWidth={1.8} /></div>
          <div>
            <strong>نظام القضايا</strong>
            <span>إدارة أعمال المحاكم</span>
          </div>
        </div>

        <label className="court-switcher" aria-label="تحديد المحكمة النشطة">
          <div className="court-symbol"><Gavel size={16} /></div>
          <div className="court-name">
            <span>المحكمة النشطة</span>
            <select value={activeCourt} onChange={(event) => onChangeCourt(event.target.value)}>
              {courtOptions.map((court) => (
                <option key={court} value={court}>{court}</option>
              ))}
            </select>
          </div>
          <ChevronDown size={15} className="court-chevron" />
        </label>

        <div className="nav-caption">مساحة العمل</div>
        <nav className="primary-nav" aria-label="التنقل الرئيسي">
          {visibleNavItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              title={label}
              aria-label={label}
              className={`nav-item ${activePage === id ? 'active' : ''}`}
              onClick={() => onNavigate(id)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {id === 'cases' && <small>{formatNumber(scopedCases.length)}</small>}
              {id === 'sessions' && <small>{formatNumber(scopedSessions.length)}</small>}
              {id === 'chat' && unreadChatCount > 0 && (
                <small className="nav-unread-badge">{formatNumber(unreadChatCount)}</small>
              )}
            </button>
          ))}
          {canOpenControlPanel && (
            <button
              type="button"
              title="لوحة التحكم"
              aria-label="لوحة التحكم"
              className={`nav-item ${activePage === 'settings' ? 'active' : ''}`}
              onClick={() => onNavigate('settings')}
            >
              <Settings2 size={18} strokeWidth={1.8} />
              <span>لوحة التحكم</span>
            </button>
          )}
        </nav>

        <div className="sidebar-rule" />
        <div className="nav-caption">ملخص اليوم</div>
        <div className="sidebar-summary">
          <div>
            <span>جلسات اليوم</span>
            <strong>{formatNumber(todaySessionsCount)}</strong>
          </div>
          <div>
            <span>بحاجة لمتابعة</span>
            <strong>{formatNumber(followUpCount)}</strong>
          </div>
        </div>

        <div className="sidebar-bottom">
          <div className="secure-note">
            <ShieldCheck size={17} />
            <span>وصول مخصص · <strong>{roleLabel}</strong></span>
          </div>
          <div className="profile-row">
            <div className="avatar" aria-hidden="true">{avatarChar}</div>
            <div className="profile-meta">
              <strong title={displayName}>{displayName}</strong>
              <span>{roleLabel}</span>
            </div>
            <button
              type="button"
              className="icon-button logout-button"
              aria-label="تسجيل الخروج"
              title="تسجيل الخروج"
              onClick={onLogout}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <nav className="mobile-bottom-nav" aria-label="التنقل السريع">
        {NAV_ITEMS.filter((item) => mobilePrimaryIds.includes(item.id)).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`mobile-nav-tab ${activePage === id ? 'active' : ''}`}
            onClick={() => { setMoreOpen(false); onNavigate(id) }}
          >
            <Icon size={20} strokeWidth={1.9} />
            <span>{label}</span>
          </button>
        ))}
        <button
          type="button"
          className={`mobile-nav-tab ${mobileSecondaryActive || moreOpen ? 'active' : ''}`}
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <MoreHorizontal size={20} strokeWidth={1.9} />
          <span>المزيد</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="mobile-more-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setMoreOpen(false) }}>
          <div className="mobile-more-sheet" role="dialog" aria-label="خيارات إضافية">
            <div className="mobile-more-head">
              <strong>{displayName} ({roleLabel})</strong>
              <button type="button" className="icon-button" aria-label="إغلاق" onClick={() => setMoreOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <label className="mobile-court-field">
              <span>المحكمة النشطة</span>
              <select value={activeCourt} onChange={(e) => onChangeCourt(e.target.value)}>
                {courtOptions.map((court) => (
                  <option key={court} value={court}>{court}</option>
                ))}
              </select>
            </label>
            <div className="mobile-more-actions">
              <button
                type="button"
                className={`mobile-more-link ${activePage === 'locations' ? 'active' : ''}`}
                onClick={() => { onNavigate('locations'); setMoreOpen(false) }}
              >
                <FileArchive size={18} />
                <span>حركة الملفات</span>
              </button>
              {canViewReports && (
                <button
                  type="button"
                  className={`mobile-more-link ${activePage === 'reports' ? 'active' : ''}`}
                  onClick={() => { onNavigate('reports'); setMoreOpen(false) }}
                >
                  <Activity size={18} />
                  <span>التقارير والإحصاءات</span>
                </button>
              )}
              {canOpenControlPanel && (
                <button
                  type="button"
                  className={`mobile-more-link ${activePage === 'settings' ? 'active' : ''}`}
                  onClick={() => { onNavigate('settings'); setMoreOpen(false) }}
                >
                  <Settings2 size={18} />
                  <span>لوحة التحكم</span>
                </button>
              )}
              <button type="button" className="mobile-more-link danger" onClick={() => { setMoreOpen(false); onLogout() }}>
                <LogOut size={18} />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
