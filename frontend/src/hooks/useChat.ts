import { useEffect, useRef } from 'react'
import { useAppStore, ToolCallEvent } from '../store/appStore'

interface ChatEvent {
  type: 'tool_start' | 'tool_result' | 'answer' | 'done' | 'error'
  data: Record<string, unknown>
}

export function useChat() {
  const {
    serverUrl,
    activeConnection, activeChatSession,
    addMessage, updateMessage, clearActiveChat, setSessionId,
  } = useAppStore()

  const toolCallsRef = useRef<Map<string, ToolCallEvent[]>>(new Map())
  const currentMsgIdRef = useRef<string | null>(null)
  const esRef = useRef<EventSource | null>(null)

  // Cleanup on unmount
  useEffect(() => {
    return () => { esRef.current?.close() }
  }, [])

  const handleEvent = (event: ChatEvent, msgId: string) => {
    const { type, data } = event

    if (type === 'tool_start') {
      const toolCalls = toolCallsRef.current.get(msgId) ?? []
      toolCalls.push({
        tool: (data.tool as string) ?? '',
        collection: (data.collection as string) ?? '',
        operation: (data.operation as string) ?? 'aggregate',
        stages: data.stages as number | undefined,
      })
      toolCallsRef.current.set(msgId, toolCalls)
      updateMessage(msgId, { toolCalls: [...toolCalls] })
    }

    else if (type === 'tool_result') {
      const toolCalls = toolCallsRef.current.get(msgId) ?? []
      const last = toolCalls[toolCalls.length - 1]
      if (last) {
        last.rows = data.rows as number | undefined
        last.scratchpadFile = data.scratchpadFile as string | undefined
        last.correctionNote = data.correctionNote as string | undefined
        last.error = data.error as string | undefined
      }
      updateMessage(msgId, { toolCalls: [...toolCalls] })
    }

    else if (type === 'answer') {
      updateMessage(msgId, { content: (data.text as string) ?? '' })
    }

    else if (type === 'done') {
      if (data.sessionId) setSessionId(data.sessionId as string)
      updateMessage(msgId, { isStreaming: false, correctionNote: (data.correctionNote as string) || undefined })
      currentMsgIdRef.current = null
      esRef.current?.close()
      esRef.current = null
    }

    else if (type === 'error') {
      updateMessage(msgId, { isStreaming: false, content: `Error: ${data.message}` })
      currentMsgIdRef.current = null
      esRef.current?.close()
      esRef.current = null
    }
  }

  const sendMessage = async (text: string) => {
    const conn = activeConnection()
    const chat = activeChatSession()
    if (!conn || !text.trim()) return

    // Close any existing stream
    esRef.current?.close()
    esRef.current = null

    const userMsgId = crypto.randomUUID()
    addMessage({ id: userMsgId, role: 'user', content: text })

    const assistantMsgId = crypto.randomUUID()
    addMessage({ id: assistantMsgId, role: 'assistant', content: '', toolCalls: [], isStreaming: true })

    toolCallsRef.current.set(assistantMsgId, [])
    currentMsgIdRef.current = assistantMsgId

    const params = new URLSearchParams({
      connectionId: conn.connectionId,
      dbName: conn.selectedDb,
      collection: conn.selectedCollection,
      message: text,
      sessionId: chat?.sessionId ?? '',
    })

    const url = `${serverUrl}/chat/stream?${params}`
    const es = new EventSource(url)
    esRef.current = es

    es.onmessage = (e) => {
      const msgId = currentMsgIdRef.current
      if (!msgId) return
      try {
        const event: ChatEvent = JSON.parse(e.data)
        handleEvent(event, msgId)
      } catch {
        // ignore parse errors
      }
    }

    es.onerror = () => {
      const msgId = currentMsgIdRef.current
      if (msgId) {
        updateMessage(msgId, { isStreaming: false, content: 'Connection to backend server lost. Is the server running?' })
        currentMsgIdRef.current = null
      }
      es.close()
      esRef.current = null
    }
  }

  return { sendMessage, clearMessages: clearActiveChat }
}
