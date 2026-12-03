import { WebSocket, WebSocketServer } from 'ws'
import { findSession, hashToken } from './auth.js'
import { normalizePermissions } from '../src/utils/permissions.js'

export function createRealtimeHub(httpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 })
  const clientsByUserId = new Map()

  function getOnlineUserIds() {
    return Array.from(clientsByUserId.entries())
      .filter(([, sockets]) => sockets.size > 0)
      .map(([userId]) => String(userId))
  }

  function safeSend(socket, payload) {
    if (socket.readyState !== WebSocket.OPEN) return
    try {
      socket.send(JSON.stringify(payload))
    } catch {
      // Ignore closed socket send errors
    }
  }

  function broadcastToAll(payload, excludeUserId = null) {
    const excluded = excludeUserId !== null && excludeUserId !== undefined ? String(excludeUserId) : null
    for (const [uid, sockets] of clientsByUserId.entries()) {
      if (excluded && String(uid) === excluded) continue
      for (const socket of sockets) {
        safeSend(socket, payload)
      }
    }
  }

  function sendToUser(userId, payload) {
    const sockets = clientsByUserId.get(String(userId))
    if (!sockets) return
    for (const socket of sockets) {
      safeSend(socket, payload)
    }
  }

  function broadcastPresence() {
    broadcastToAll({
      type: 'presence:update',
      onlineUserIds: getOnlineUserIds(),
    })
  }

  function broadcastChatMessage(message) {
    const payload = { type: 'chat:message', message }
    if (message.roomType === 'public') {
      broadcastToAll(payload)
      return
    }
    sendToUser(message.senderId, payload)
    if (message.recipientId && String(message.recipientId) !== String(message.senderId)) {
      sendToUser(message.recipientId, payload)
    }
  }

  function broadcastNotification(notification) {
    const payload = { type: 'notification:created', notification }
    if (notification.recipientId) {
      sendToUser(notification.recipientId, payload)
      return
    }
    broadcastToAll(payload, notification.senderId || null)
  }

  function broadcastWorkspaceUpdate({ version, actorId, actorName, summary }) {
    broadcastToAll({
      type: 'workspace:updated',
      version,
      actorId: actorId ? String(actorId) : null,
      actorName: actorName || '',
      summary: summary || null,
    }, actorId)
  }

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const requestUrl = new URL(request.url || '/', 'http://localhost')
      if (requestUrl.pathname !== '/ws') {
        socket.destroy()
        return
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request)
      })
    } catch {
      socket.destroy()
    }
  })

  wss.on('connection', (ws) => {
    ws.isAlive = true
    ws.authenticatedUser = null

    const authTimer = setTimeout(() => {
      if (!ws.authenticatedUser && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Auth timeout')
      }
    }, 8000)

    ws.on('pong', () => {
      ws.isAlive = true
    })

    ws.on('message', async (raw) => {
      let data
      try {
        data = JSON.parse(String(raw))
      } catch {
        return
      }
      if (!data || typeof data !== 'object') return

      if (data.type === 'ping') {
        safeSend(ws, { type: 'pong' })
        return
      }

      if (data.type === 'auth') {
        const token = typeof data.token === 'string' ? data.token.trim() : ''
        if (!token) {
          safeSend(ws, { type: 'auth:error', error: 'رمز الجلسة مطلوب.' })
          ws.close(4002, 'Missing token')
          return
        }
        try {
          const user = await findSession(hashToken(token))
          if (!user) {
            safeSend(ws, { type: 'auth:error', error: 'انتهت صلاحية الجلسة.' })
            ws.close(4003, 'Session expired')
            return
          }
          clearTimeout(authTimer)
          const uid = String(user.id)
          ws.authenticatedUser = {
            id: uid,
            username: user.username,
            role: user.role,
            permissions: normalizePermissions(user.permissions_json, user.role),
          }

          if (!clientsByUserId.has(uid)) {
            clientsByUserId.set(uid, new Set())
          }
          clientsByUserId.get(uid).add(ws)

          safeSend(ws, {
            type: 'auth:ok',
            userId: uid,
            onlineUserIds: getOnlineUserIds(),
          })
          broadcastPresence()
        } catch {
          safeSend(ws, { type: 'auth:error', error: 'تعذر التحقق من الجلسة.' })
          ws.close(4004, 'Auth failed')
        }
      }
    })

    ws.on('close', () => {
      clearTimeout(authTimer)
      const uid = ws.authenticatedUser?.id
      if (!uid) return
      const set = clientsByUserId.get(uid)
      if (set) {
        set.delete(ws)
        if (set.size === 0) {
          clientsByUserId.delete(uid)
        }
        broadcastPresence()
      }
    })

    ws.on('error', () => {
      clearTimeout(authTimer)
    })
  })

  const heartbeatInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate()
        continue
      }
      ws.isAlive = false
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping()
      }
    }
  }, 25000)

  function close() {
    clearInterval(heartbeatInterval)
    for (const ws of wss.clients) {
      try {
        ws.close(1001, 'Server shutting down')
      } catch {
        // Ignore close error
      }
    }
    wss.close()
  }

  return {
    getOnlineUserIds,
    broadcastPresence,
    broadcastChatMessage,
    broadcastNotification,
    broadcastWorkspaceUpdate,
    sendToUser,
    close,
  }
}
