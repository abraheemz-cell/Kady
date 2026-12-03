import { useEffect, useRef, useState } from 'react'
import { getSessionToken, getWebSocketUrl } from '../api.js'

export function useRealtimeSync({
  authenticated,
  onPresence,
  onChatMessage,
  onNotificationCreated,
  onNotificationRead,
  onNotificationReadAll,
  onWorkspaceUpdated,
}) {
  const [connected, setConnected] = useState(false)
  const [onlineUserIds, setOnlineUserIds] = useState([])
  const callbacksRef = useRef({
    onPresence,
    onChatMessage,
    onNotificationCreated,
    onNotificationRead,
    onNotificationReadAll,
    onWorkspaceUpdated,
  })

  useEffect(() => {
    callbacksRef.current = {
      onPresence,
      onChatMessage,
      onNotificationCreated,
      onNotificationRead,
      onNotificationReadAll,
      onWorkspaceUpdated,
    }
  }, [onPresence, onChatMessage, onNotificationCreated, onNotificationRead, onNotificationReadAll, onWorkspaceUpdated])

  useEffect(() => {
    if (!authenticated || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      setConnected(false)
      setOnlineUserIds([])
      return undefined
    }

    let cancelled = false
    let socket = null
    let reconnectTimer = null
    let pingTimer = null
    let attempt = 0

    function clearTimers() {
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      if (pingTimer) {
        window.clearInterval(pingTimer)
        pingTimer = null
      }
    }

    async function connect() {
      if (cancelled) return
      const token = await getSessionToken().catch(() => '')
      if (!token || cancelled) return

      try {
        socket = new WebSocket(getWebSocketUrl())
      } catch {
        scheduleReconnect()
        return
      }

      socket.onopen = () => {
        if (cancelled) {
          socket?.close()
          return
        }
        attempt = 0
        socket.send(JSON.stringify({ type: 'auth', token }))
        pingTimer = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }))
          }
        }, 20000)
      }

      socket.onmessage = (event) => {
        let payload
        try {
          payload = JSON.parse(event.data)
        } catch {
          return
        }
        if (!payload || typeof payload !== 'object') return

        if (payload.type === 'auth:ok') {
          setConnected(true)
          const ids = Array.isArray(payload.onlineUserIds) ? payload.onlineUserIds : []
          setOnlineUserIds(ids)
          callbacksRef.current.onPresence?.(ids)
        } else if (payload.type === 'presence:update') {
          const ids = Array.isArray(payload.onlineUserIds) ? payload.onlineUserIds : []
          setOnlineUserIds(ids)
          callbacksRef.current.onPresence?.(ids)
        } else if (payload.type === 'chat:message' && payload.message) {
          callbacksRef.current.onChatMessage?.(payload.message)
        } else if (payload.type === 'notification:created' && payload.notification) {
          callbacksRef.current.onNotificationCreated?.(payload.notification)
        } else if (payload.type === 'notification:read' && payload.notificationId) {
          callbacksRef.current.onNotificationRead?.(payload.notificationId)
        } else if (payload.type === 'notification:read-all') {
          callbacksRef.current.onNotificationReadAll?.(payload.readIds || [])
        } else if (payload.type === 'workspace:updated') {
          callbacksRef.current.onWorkspaceUpdated?.(payload)
        }
      }

      socket.onclose = () => {
        clearTimers()
        setConnected(false)
        if (!cancelled) {
          scheduleReconnect()
        }
      }

      socket.onerror = () => {
        setConnected(false)
      }
    }

    function scheduleReconnect() {
      if (cancelled || reconnectTimer) return
      const delay = Math.min(10000, 1000 * (2 ** Math.min(attempt, 3)))
      attempt += 1
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null
        connect()
      }, delay)
    }

    connect()

    return () => {
      cancelled = true
      clearTimers()
      setConnected(false)
      setOnlineUserIds([])
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close()
      }
    }
  }, [authenticated])

  return { connected, onlineUserIds }
}
