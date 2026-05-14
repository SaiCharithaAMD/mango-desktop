import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../store/appStore'
import { useChat } from '../hooks/useChat'
import { MessageBubble } from './MessageBubble'

const COLLECTION_EXAMPLES = [
  'Show me 5 sample documents from this collection',
  'How many documents are in this collection?',
  'What are all the unique values for the first field?',
  'Show me the most recently added documents',
  'What fields does this collection have?',
]

const DB_EXAMPLES = [
  'What collections are in this database and how many documents does each have?',
  'Which collection has the most data?',
  'Find anything related to users or accounts across all collections',
  'Give me a summary of what data is stored in this database',
  'Which collections have data added in the last 30 days?',
]

export function ChatPanel() {
  const { activeConnection, activeChatSession, newChatSession } = useAppStore()
  const { sendMessage, clearMessages } = useChat()
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const conn = activeConnection()
  const chat = activeChatSession()
  const messages = chat?.messages ?? []

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async () => {
    const text = input.trim()
    if (!text || sending) return
    setInput('')
    setSending(true)
    try { await sendMessage(text) }
    finally { setSending(false) }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() }
  }

  if (!conn || !chat) return null

  const isStreaming = messages.some((m) => m.isStreaming)

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950 min-w-0">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-slate-800 flex-shrink-0 select-none">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-slate-500 flex-shrink-0">Chatting about</span>
          <span className="chip bg-slate-800 text-slate-300 border border-slate-700 font-mono flex-shrink-0">
            {conn.selectedDb}
          </span>
          <span className="text-slate-600 text-xs flex-shrink-0">›</span>
          {conn.selectedCollection ? (
            <span className="chip bg-violet-900/40 text-violet-300 border border-violet-700/30 font-mono flex-shrink-0">
              {conn.selectedCollection}
            </span>
          ) : (
            <span className="chip bg-indigo-900/40 text-indigo-300 border border-indigo-700/30 flex-shrink-0 flex items-center gap-1">
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064" />
              </svg>
              All collections
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button onClick={newChatSession} className="btn-ghost text-xs flex items-center gap-1">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            New chat
          </button>
          <button onClick={clearMessages} className="btn-ghost text-xs" disabled={messages.length === 0}>
            Clear
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {messages.length === 0 ? (
          <WelcomeScreen
            isWholeDb={!conn.selectedCollection}
            onExample={(q) => { setInput(q); textareaRef.current?.focus() }}
          />
        ) : (
          messages.map((m) => <MessageBubble key={m.id} message={m} />)
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex-shrink-0 px-6 py-4 border-t border-slate-800 select-none">
        <div className={`flex items-end gap-3 rounded-xl border transition-colors
          ${isStreaming ? 'border-slate-700/50 bg-slate-900/50' : 'border-slate-700 bg-slate-900 focus-within:border-violet-500/60'}`}>
          <textarea
            ref={textareaRef}
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-600 px-4 py-3
                       resize-none focus:outline-none min-h-[44px] max-h-36"
            placeholder={isStreaming
              ? 'Waiting for response...'
              : conn.selectedCollection
              ? `Ask about ${conn.selectedCollection}…`
              : `Ask anything about ${conn.selectedDb}…`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isStreaming}
            rows={1}
          />
          <button onClick={handleSend} disabled={!input.trim() || isStreaming || sending}
            className="m-2 p-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white
                       disabled:opacity-30 disabled:cursor-not-allowed transition-colors flex-shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
            </svg>
          </button>
        </div>
        <p className="text-xs text-slate-700 mt-2 text-center">Enter to send · Shift+Enter for new line</p>
      </div>
    </div>
  )
}

function WelcomeScreen({ onExample, isWholeDb }: { onExample: (q: string) => void; isWholeDb: boolean }) {
  const examples = isWholeDb ? DB_EXAMPLES : COLLECTION_EXAMPLES
  return (
    <div className="flex flex-col items-center justify-center h-full text-center py-16">
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4
        ${isWholeDb
          ? 'bg-gradient-to-br from-indigo-600/20 to-violet-700/20 border border-indigo-500/20'
          : 'bg-gradient-to-br from-violet-600/20 to-indigo-700/20 border border-violet-500/20'}`}>
        {isWholeDb ? (
          <svg className="w-6 h-6 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064" />
          </svg>
        ) : (
          <svg className="w-6 h-6 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
        )}
      </div>
      <h3 className="text-slate-300 font-medium mb-1">
        {isWholeDb ? 'Ask anything across the database' : 'Ask anything about your data'}
      </h3>
      <p className="text-slate-600 text-sm mb-8 max-w-sm">
        {isWholeDb
          ? 'The assistant will search across all collections to find the answer'
          : 'Use natural language to query, count, filter, and explore your MongoDB collection'}
      </p>
      <div className="grid grid-cols-1 gap-2 w-full max-w-sm">
        {examples.map((q) => (
          <button key={q} onClick={() => onExample(q)}
            className="text-left text-sm text-slate-400 hover:text-violet-300 hover:bg-violet-500/10
                       px-4 py-2.5 rounded-lg border border-slate-800 hover:border-violet-500/30 transition-all duration-150">
            {q}
          </button>
        ))}
      </div>
    </div>
  )
}
