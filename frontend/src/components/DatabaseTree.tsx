import { useState } from 'react'
import { useAppStore } from '../store/appStore'
import { useMongo } from '../hooks/useMongo'

export function DatabaseTree() {
  const {
    activeConnection, activeTab, activeChatSession,
    isLoadingCollections, toggleSettings,
    newChatSession, setActiveChatSession, deleteChat,
  } = useAppStore()
  const { disconnect, selectDb, selectCollection, getSchemaFields } = useMongo()

  const conn = activeConnection()
  const tab = activeTab()
  const activeChat = activeChatSession()

  const [expandedDbs, setExpandedDbs] = useState<Set<string>>(
    new Set(conn ? [conn.selectedDb] : [])
  )
  const [schemaPopover, setSchemaPopover] = useState<{ col: string; fields: string[] } | null>(null)
  const [schemaLoading, setSchemaLoading] = useState('')

  if (!conn || !tab) return null

  const toggleDb = async (db: string) => {
    const next = new Set(expandedDbs)
    if (next.has(db)) { next.delete(db) } else {
      next.add(db)
      if (db !== conn.selectedDb) await selectDb(db)
    }
    setExpandedDbs(next)
  }

  const showSchema = async (col: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (schemaLoading) return
    setSchemaLoading(col)
    try {
      const fields = await getSchemaFields(col)
      setSchemaPopover({ col, fields })
    } finally { setSchemaLoading('') }
  }

  const uriDisplay = conn.uri.replace(/\/\/[^:]+:[^@]+@/, '//***:***@')

  // All chats, most recent first
  const recentChats = [...tab.chatSessions].reverse()

  return (
    <aside className="flex-shrink-0 bg-slate-900 border-r border-violet-500/10 flex flex-col h-full select-none" style={{ width: 'var(--sidebar-width, 288px)' }}>
      {/* Connection header */}
      <div className="p-3 border-b border-slate-800">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50" />
            <span className="text-xs font-medium text-slate-300 truncate max-w-[160px]" title={conn.uri}>
              {uriDisplay}
            </span>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button onClick={toggleSettings} title="Settings"
              className="p-1 text-slate-500 hover:text-slate-300 rounded hover:bg-slate-800 transition-colors">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
            <button onClick={() => disconnect()} title="Disconnect"
              className="p-1 text-slate-500 hover:text-red-400 rounded hover:bg-slate-800 transition-colors">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Chat sessions */}
        <div className="px-3 pt-3 pb-1">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Chats</span>
            <button onClick={newChatSession}
              className="flex items-center gap-1 text-xs text-violet-400 hover:text-violet-300 transition-colors"
              title="New chat">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              New
            </button>
          </div>
          <div className="space-y-0.5">
            {recentChats.map((chat) => {
              const isActive = chat.id === tab.activeChatId
              return (
                <div key={chat.id} className="group relative flex items-center">
                  <button
                    onClick={() => setActiveChatSession(chat.id)}
                    className={`flex-1 min-w-0 text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors flex items-center gap-2 pr-7
                      ${isActive ? 'bg-violet-500/20 text-violet-200' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'}`}
                  >
                    <svg className="w-3 h-3 flex-shrink-0 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                    </svg>
                    <span className="truncate">{chat.title}</span>
                  </button>
                  {/* Delete button — visible on hover */}
                  <button
                    onClick={(e) => { e.stopPropagation(); deleteChat(chat.id) }}
                    title="Delete chat"
                    className="absolute right-1 opacity-0 group-hover:opacity-100 p-1 rounded text-slate-600 hover:text-red-400 hover:bg-red-950/30 transition-all"
                  >
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              )
            })}
          </div>
        </div>

        {/* Divider */}
        <div className="mx-3 my-2 border-t border-slate-800" />

        {/* Database tree */}
        <div className="px-1 pb-2">
          <div className="px-2 mb-1.5">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">Databases</span>
          </div>
          {conn.databases.map((db) => {
            const isExpanded = expandedDbs.has(db)
            const isActiveDb = db === conn.selectedDb
            return (
              <div key={db}>
                <button onClick={() => toggleDb(db)}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-violet-500/10
                    ${isActiveDb ? 'text-violet-300' : 'text-slate-400'}`}>
                  <svg className={`w-3 h-3 transition-transform flex-shrink-0 ${isExpanded ? 'rotate-90' : ''}`}
                    fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                  <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                      d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4" />
                  </svg>
                  <span className="text-xs font-medium truncate">{db}</span>
                  {isLoadingCollections && isActiveDb && (
                    <svg className="w-3 h-3 animate-spin ml-auto flex-shrink-0 text-violet-400" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  )}
                </button>

                {isExpanded && isActiveDb && (
                  <div className="pb-1">
                    {/* All collections — whole-database mode */}
                    <button
                      onClick={() => selectCollection('')}
                      className={`w-full flex items-center gap-2 pl-8 pr-3 py-1.5 text-left text-xs transition-colors
                        ${conn.selectedCollection === ''
                          ? 'bg-violet-500/20 text-violet-200 font-medium'
                          : 'text-slate-500 hover:bg-violet-500/10 hover:text-slate-300'}`}
                    >
                      <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                          d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064" />
                      </svg>
                      <span className="italic">All collections</span>
                    </button>

                    {/* Thin divider */}
                    <div className="ml-8 mr-3 my-1 border-t border-slate-800" />

                    {conn.collections.map((col) => {
                      const isActive = col === conn.selectedCollection
                      return (
                        <div key={col} className="relative group">
                          <button onClick={() => selectCollection(col)}
                            className={`w-full flex items-center gap-2 pl-8 pr-8 py-1.5 text-left text-xs transition-colors
                              ${isActive ? 'bg-violet-500/20 text-violet-200 font-medium' : 'text-slate-400 hover:bg-violet-500/10 hover:text-slate-200'}`}>
                            <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 10h18M3 14h18M3 6h18M3 18h18" />
                            </svg>
                            <span className="truncate">{col}</span>
                          </button>
                          <button onClick={(e) => showSchema(col, e)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 p-1 text-slate-600 hover:text-violet-400 rounded transition-all"
                            title="Preview schema">
                            {schemaLoading === col ? (
                              <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                              </svg>
                            ) : (
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                  d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                              </svg>
                            )}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Schema popover */}
      {schemaPopover && (
        <div className="fixed inset-0 z-40" onClick={() => setSchemaPopover(null)}>
          <div className="absolute left-72 top-1/4 ml-2 card p-4 w-72 animate-slide-up z-50" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-mono font-medium text-violet-300">{schemaPopover.col}</span>
              <button onClick={() => setSchemaPopover(null)} className="text-slate-500 hover:text-slate-300">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {schemaPopover.fields.map((f) => (
                <span key={f} className="chip bg-slate-700 text-slate-300 font-mono">{f}</span>
              ))}
              {schemaPopover.fields.length === 0 && <span className="text-xs text-slate-500">No fields found</span>}
            </div>
          </div>
        </div>
      )}
    </aside>
  )
}
