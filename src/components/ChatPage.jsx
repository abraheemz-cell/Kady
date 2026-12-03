import { useEffect, useRef, useState } from 'react'
import {
  Download,
  FileText,
  Globe,
  ImagePlus,
  Lock,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react'
import { fetchChatAttachmentBlob } from '../api.js'
import {
  MAX_CHAT_ATTACHMENTS_PER_MESSAGE,
  MAX_CHAT_ATTACHMENT_BYTES,
  countUnreadChatNotifications,
  formatFileSize,
  isSafeImageMime,
  sortPresenceUsers,
} from '../utils/chatLogic.js'
import { formatDateTime, formatNumber } from '../utils/dateUtils.js'
import { ROLE_LABELS } from '../utils/permissions.js'

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      const commaIndex = result.indexOf(',')
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result)
    }
    reader.onerror = () => reject(new Error('تعذر قراءة الملف المحدد.'))
    reader.readAsDataURL(file)
  })
}

function ChatAttachmentView({ attachment, onPreviewImage, onNotify }) {
  const [imageUrl, setImageUrl] = useState('')
  const [loading, setLoading] = useState(attachment.isImage)
  const [downloading, setDownloading] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!attachment.isImage) return undefined
    let active = true
    let objectUrl = ''
    setLoading(true)
    setFailed(false)
    fetchChatAttachmentBlob(attachment.id)
      .then(({ url }) => {
        objectUrl = url
        if (active) {
          setImageUrl(url)
        } else {
          URL.revokeObjectURL(url)
        }
      })
      .catch(() => {
        if (active) setFailed(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [attachment.id, attachment.isImage])

  async function handleDownload() {
    setDownloading(true)
    try {
      const { url } = await fetchChatAttachmentBlob(attachment.id)
      const link = document.createElement('a')
      link.href = url
      link.download = attachment.fileName || 'مرفق'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      onNotify?.(error.message || 'تعذر تنزيل المرفق')
    } finally {
      setDownloading(false)
    }
  }

  if (attachment.isImage) {
    return (
      <div className="chat-image-card">
        {loading ? (
          <div className="chat-image-placeholder">جارٍ تحميل الصورة...</div>
        ) : failed || !imageUrl ? (
          <div className="chat-image-placeholder">تعذر عرض الصورة</div>
        ) : (
          <button
            type="button"
            className="chat-image-trigger"
            aria-label={`معاينة صورة ${attachment.fileName}`}
            onClick={() => onPreviewImage({ url: imageUrl, attachment })}
          >
            <img src={imageUrl} alt={attachment.fileName} referrerPolicy="no-referrer" />
          </button>
        )}
        <div className="chat-attachment-foot">
          <span title={attachment.fileName}>{attachment.fileName}</span>
          <button
            type="button"
            className="icon-button"
            disabled={downloading}
            aria-label={`تنزيل ${attachment.fileName}`}
            title="تنزيل الصورة"
            onClick={handleDownload}
          >
            <Download size={14} />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="chat-file-card">
      <span className="chat-file-icon" aria-hidden="true">
        <FileText size={18} />
      </span>
      <div className="chat-file-meta">
        <strong title={attachment.fileName}>{attachment.fileName}</strong>
        <span className="tabular-nums">{formatFileSize(attachment.sizeBytes)}</span>
      </div>
      <button
        type="button"
        className="button-secondary chat-file-download"
        disabled={downloading}
        onClick={handleDownload}
      >
        <Download size={14} />
        <span>{downloading ? 'جارٍ...' : 'تنزيل'}</span>
      </button>
    </div>
  )
}

export function ChatPage({
  currentUser,
  chatUsers,
  onlineUserIds,
  realtimeConnected,
  roomType,
  selectedPeerId,
  messages,
  loadingMessages,
  syncedNotifications,
  onSelectPublicRoom,
  onSelectPrivatePeer,
  onRefreshUsers,
  onSendMessage,
  onNotify,
}) {
  const [userFilter, setUserFilter] = useState('')
  const [draft, setDraft] = useState('')
  const [stagedFiles, setStagedFiles] = useState([])
  const [sending, setSending] = useState(false)
  const [mobileRosterOpen, setMobileRosterOpen] = useState(false)
  const [lightbox, setLightbox] = useState(null)

  const messagesEndRef = useRef(null)
  const imageInputRef = useRef(null)
  const fileInputRef = useRef(null)
  const stagedFilesRef = useRef(stagedFiles)

  useEffect(() => {
    stagedFilesRef.current = stagedFiles
  }, [stagedFiles])

  useEffect(() => () => {
    stagedFilesRef.current.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
    })
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, roomType, selectedPeerId])

  useEffect(() => {
    function onKey(event) {
      if (event.key === 'Escape' && lightbox) {
        setLightbox(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox])

  const peers = sortPresenceUsers(chatUsers, onlineUserIds, currentUser?.id)
  const filteredPeers = userFilter.trim()
    ? peers.filter((user) => {
        const q = userFilter.trim().toLowerCase()
        const roleLabel = ROLE_LABELS[user.role] || user.role
        return user.username.toLowerCase().includes(q) || roleLabel.toLowerCase().includes(q)
      })
    : peers

  const activePeer = roomType === 'private'
    ? peers.find((user) => user.id === String(selectedPeerId)) || null
    : null

  const onlinePeersCount = peers.filter((user) => user.online).length
  const totalOnlineCount = onlinePeersCount + (realtimeConnected ? 1 : 0)
  const unreadCounts = countUnreadChatNotifications(syncedNotifications)

  function stageSelectedFiles(fileList, imagesOnly = false) {
    const incoming = Array.from(fileList || [])
    if (incoming.length === 0) return

    const remainingSlots = MAX_CHAT_ATTACHMENTS_PER_MESSAGE - stagedFiles.length
    if (remainingSlots <= 0) {
      onNotify?.(`الحد الأقصى ${formatNumber(MAX_CHAT_ATTACHMENTS_PER_MESSAGE)} مرفقات في الرسالة الواحدة.`)
      return
    }

    const accepted = []
    for (const file of incoming.slice(0, remainingSlots)) {
      if (file.size <= 0 || file.size > MAX_CHAT_ATTACHMENT_BYTES) {
        onNotify?.(`تجاوز الملف "${file.name}" الحد المسموح (5 ميجابايت).`)
        continue
      }
      if (imagesOnly && !isSafeImageMime(file.type)) {
        onNotify?.(`الملف "${file.name}" ليس صورة بصيغة مدعومة (PNG, JPG, WEBP, GIF).`)
        continue
      }
      const isImage = isSafeImageMime(file.type)
      accepted.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        isImage,
        previewUrl: isImage ? URL.createObjectURL(file) : '',
      })
    }

    if (accepted.length > 0) {
      setStagedFiles((prev) => [...prev, ...accepted])
    }
  }

  function removeStagedFile(localId) {
    setStagedFiles((prev) => {
      const target = prev.find((item) => item.localId === localId)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((item) => item.localId !== localId)
    })
  }

  async function handleSubmit(event) {
    event?.preventDefault?.()
    if (sending) return
    if (roomType === 'private' && !activePeer) {
      onNotify?.('اختر مستخدماً من قائمة المتصلين للدردشة الخاصة.')
      setMobileRosterOpen(true)
      return
    }
    if (!draft.trim() && stagedFiles.length === 0) return

    setSending(true)
    try {
      const encodedAttachments = await Promise.all(
        stagedFiles.map(async (item) => ({
          fileName: item.name,
          mimeType: item.mimeType,
          dataBase64: await readFileAsBase64(item.file),
        })),
      )

      await onSendMessage({
        roomType,
        recipientId: roomType === 'private' ? activePeer.id : null,
        body: draft,
        attachments: encodedAttachments,
      })

      setDraft('')
      stagedFiles.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
      })
      setStagedFiles([])
    } catch (error) {
      onNotify?.(error.message || 'تعذر إرسال الرسالة.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="chat-workspace" aria-label="نافذة الدردشة والتواصل الفوري">
      <div className="chat-shell">
        <aside className={`chat-roster-panel ${mobileRosterOpen ? 'is-mobile-open' : ''}`} aria-label="المستخدمون المتصلون وغرف الدردشة">
          <div className="chat-roster-head">
            <div>
              <strong>المستخدمون المتصلون</strong>
              <span className="chat-presence-summary tabular-nums">
                <i className={`presence-dot ${realtimeConnected ? 'is-online' : 'is-offline'}`} aria-hidden="true" />
                {realtimeConnected ? `متصل الآن: ${formatNumber(totalOnlineCount)}` : 'جارٍ إعادة الاتصال...'}
              </span>
            </div>
            <div className="chat-roster-head-actions">
              <button
                type="button"
                className="icon-button"
                aria-label="تحديث قائمة المستخدمين"
                title="تحديث قائمة المستخدمين"
                onClick={onRefreshUsers}
              >
                <RefreshCw size={15} />
              </button>
              <button
                type="button"
                className="icon-button chat-roster-close"
                aria-label="إغلاق قائمة المستخدمين"
                onClick={() => setMobileRosterOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="chat-channel-section">
            <span className="chat-section-label">غرفة الدردشة العامة</span>
            <button
              type="button"
              className={`chat-channel-btn ${roomType === 'public' ? 'active' : ''}`}
              onClick={() => {
                onSelectPublicRoom()
                setMobileRosterOpen(false)
              }}
            >
              <span className="chat-channel-icon is-public"><Globe size={16} /></span>
              <span className="chat-channel-text">
                <strong>الدردشة العامة</strong>
                <small>مفتوحة لجميع مستخدمي النظام</small>
              </span>
              {unreadCounts.publicUnread > 0 && (
                <span className="chat-unread-count tabular-nums">{formatNumber(unreadCounts.publicUnread)}</span>
              )}
            </button>
          </div>

          <div className="chat-channel-section chat-peers-section">
            <div className="chat-peers-header">
              <span className="chat-section-label">الدردشة الخاصة ({formatNumber(peers.length)})</span>
            </div>
            <label className="chat-user-search">
              <Search size={14} />
              <input
                type="search"
                value={userFilter}
                onChange={(event) => setUserFilter(event.target.value)}
                placeholder="ابحث عن مستخدم..."
                aria-label="بحث في قائمة المستخدمين"
              />
            </label>

            <div className="chat-peers-list" role="list">
              {filteredPeers.length === 0 ? (
                <p className="chat-peers-empty">لا يوجد مستخدمون آخرون مطابقون.</p>
              ) : (
                filteredPeers.map((user) => {
                  const isSelected = roomType === 'private' && String(selectedPeerId) === user.id
                  const unreadForPeer = unreadCounts.privateByPeerId[user.id] || 0
                  const userRoleLabel = ROLE_LABELS[user.role] || user.role
                  return (
                    <button
                      key={user.id}
                      type="button"
                      role="listitem"
                      className={`chat-peer-btn ${isSelected ? 'active' : ''}`}
                      onClick={() => {
                        onSelectPrivatePeer(user.id)
                        setMobileRosterOpen(false)
                      }}
                    >
                      <span className="chat-peer-avatar" aria-hidden="true">
                        {user.username.slice(0, 1).toUpperCase()}
                        <i className={`presence-dot ${user.online ? 'is-online' : 'is-offline'}`} />
                      </span>
                      <span className="chat-peer-meta">
                        <strong>{user.username}</strong>
                        <small>
                          {userRoleLabel} · {user.online ? 'متصل الآن' : 'غير متصل'}
                        </small>
                      </span>
                      {unreadForPeer > 0 && (
                        <span className="chat-unread-count tabular-nums">{formatNumber(unreadForPeer)}</span>
                      )}
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </aside>

        <div className="chat-conversation-panel">
          <div className="chat-conversation-head">
            <div className="chat-conversation-title">
              <button
                type="button"
                className="button-secondary chat-mobile-roster-btn"
                onClick={() => setMobileRosterOpen(true)}
              >
                <Users size={15} />
                <span>المتصلون ({formatNumber(totalOnlineCount)})</span>
              </button>
              <span className={`chat-room-badge ${roomType === 'private' ? 'is-private' : 'is-public'}`} aria-hidden="true">
                {roomType === 'private' ? <Lock size={16} /> : <Globe size={16} />}
              </span>
              <div>
                <strong>
                  {roomType === 'private'
                    ? (activePeer ? `دردشة خاصة مع ${activePeer.username}` : 'دردشة خاصة · اختر مستخدماً')
                    : 'الدردشة العامة'}
                </strong>
                <span>
                  {roomType === 'private'
                    ? (activePeer
                        ? `${ROLE_LABELS[activePeer.role] || activePeer.role} · ${activePeer.online ? 'متصل الآن' : 'غير متصل'}`
                        : 'اختر مستخدماً من القائمة الجانبية لبدء المحادثة الخاصة')
                    : `غرفة موحدة لجميع أعضاء المحكمة · متصلون الآن: ${formatNumber(totalOnlineCount)}`}
                </span>
              </div>
            </div>

            <div className="chat-mode-switch" role="group" aria-label="اختيار نوع الدردشة">
              <button
                type="button"
                className={`chat-mode-btn ${roomType === 'public' ? 'active' : ''}`}
                onClick={onSelectPublicRoom}
              >
                <Globe size={14} />
                <span>عامة</span>
              </button>
              <button
                type="button"
                className={`chat-mode-btn ${roomType === 'private' ? 'active' : ''}`}
                onClick={() => {
                  if (activePeer) {
                    onSelectPrivatePeer(activePeer.id)
                  } else if (peers[0]) {
                    onSelectPrivatePeer(peers[0].id)
                  } else {
                    onNotify?.('لا يوجد مستخدمون آخرون متاحون للدردشة الخاصة حالياً.')
                  }
                }}
              >
                <Lock size={14} />
                <span>خاصة</span>
              </button>
            </div>
          </div>

          <div className="chat-messages-scroll" aria-live="polite">
            {loadingMessages ? (
              <div className="chat-empty-state">
                <RefreshCw size={22} className="spin" />
                <strong>جارٍ تحميل الرسائل المتزامنة...</strong>
              </div>
            ) : roomType === 'private' && !activePeer ? (
              <div className="chat-empty-state">
                <Lock size={26} />
                <strong>اختر مستخدماً للدردشة الخاصة</strong>
                <span>انقر على أي مستخدم من قائمة المستخدمين المتصلين بجانب الدردشة لبدء مراسلة خاصة وفورية.</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="chat-empty-state">
                <MessageSquare size={26} />
                <strong>{roomType === 'private' ? `لا توجد رسائل خاصة مع ${activePeer?.username} بعد` : 'لا توجد رسائل في الدردشة العامة بعد'}</strong>
                <span>ابدأ بإرسال رسالة نصية أو صورة أو ملف وسيصل فوراً للمستلم مع إشعار متزامن.</span>
              </div>
            ) : (
              <div className="chat-messages-list">
                {messages.map((msg) => {
                  const isOwn = String(msg.senderId) === String(currentUser?.id)
                  const senderRoleLabel = ROLE_LABELS[msg.senderRole] || msg.senderRole
                  return (
                    <article key={msg.id} className={`chat-bubble-row ${isOwn ? 'is-own' : 'is-peer'}`}>
                      <div className="chat-bubble">
                        <div className="chat-bubble-meta">
                          <strong>{isOwn ? 'أنت' : msg.senderUsername}</strong>
                          <span>{senderRoleLabel}</span>
                          <span aria-hidden="true">·</span>
                          <time className="tabular-nums" dateTime={msg.createdAt}>{formatDateTime(msg.createdAt)}</time>
                        </div>
                        {msg.body && <p className="chat-bubble-body">{msg.body}</p>}
                        {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                          <div className="chat-attachments-grid">
                            {msg.attachments.map((att) => (
                              <ChatAttachmentView
                                key={att.id}
                                attachment={att}
                                onPreviewImage={setLightbox}
                                onNotify={onNotify}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  )
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          <form className="chat-composer" onSubmit={handleSubmit}>
            {stagedFiles.length > 0 && (
              <div className="chat-staged-list" aria-label="المرفقات الجاهزة للإرسال">
                {stagedFiles.map((item) => (
                  <div key={item.localId} className="chat-staged-chip">
                    {item.isImage && item.previewUrl ? (
                      <img src={item.previewUrl} alt={item.name} className="chat-staged-thumb" />
                    ) : (
                      <FileText size={16} />
                    )}
                    <div className="chat-staged-meta">
                      <span title={item.name}>{item.name}</span>
                      <small className="tabular-nums">{formatFileSize(item.size)}</small>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`إزالة ${item.name}`}
                      onClick={() => removeStagedFile(item.localId)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="chat-composer-row">
              <div className="chat-attach-actions">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  hidden
                  onChange={(event) => {
                    stageSelectedFiles(event.target.files, true)
                    event.target.value = ''
                  }}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={(event) => {
                    stageSelectedFiles(event.target.files, false)
                    event.target.value = ''
                  }}
                />
                <button
                  type="button"
                  className="icon-button chat-attach-btn"
                  aria-label="إرفاق صورة"
                  title="إرفاق صورة (PNG, JPG, WEBP)"
                  onClick={() => imageInputRef.current?.click()}
                >
                  <ImagePlus size={18} />
                </button>
                <button
                  type="button"
                  className="icon-button chat-attach-btn"
                  aria-label="إرفاق ملف"
                  title="إرفاق ملف (حتى 5 ميجابايت)"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip size={18} />
                </button>
              </div>

              <textarea
                rows={1}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    handleSubmit()
                  }
                }}
                placeholder={roomType === 'private'
                  ? (activePeer ? `اكتب رسالة خاصة إلى ${activePeer.username}...` : 'اختر مستخدماً من القائمة الجانبية أولاً...')
                  : 'اكتب رسالة في الدردشة العامة...'}
                aria-label="نص الرسالة"
              />

              <button
                type="submit"
                className="button-primary chat-send-btn"
                disabled={sending || (!draft.trim() && stagedFiles.length === 0) || (roomType === 'private' && !activePeer)}
              >
                <Send size={15} />
                <span>{sending ? 'جارٍ الإرسال...' : 'إرسال'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {lightbox && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLightbox(null)
          }}
        >
          <section className="chat-lightbox" role="dialog" aria-modal="true" aria-label={lightbox.attachment.fileName}>
            <div className="chat-lightbox-head">
              <strong>{lightbox.attachment.fileName}</strong>
              <div className="chat-lightbox-actions">
                <a
                  href={lightbox.url}
                  download={lightbox.attachment.fileName}
                  className="button-secondary"
                >
                  <Download size={14} />
                  <span>تنزيل</span>
                </a>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="إغلاق المعاينة"
                  onClick={() => setLightbox(null)}
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="chat-lightbox-body">
              <img src={lightbox.url} alt={lightbox.attachment.fileName} referrerPolicy="no-referrer" />
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
