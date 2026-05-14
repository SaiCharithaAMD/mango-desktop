import { create } from 'zustand'

export interface LLMConfig {
  apiKey: string
  baseUrl: string
  model: string
}

export interface MongoConnection {
  connectionId: string
  uri: string
  dbName: string
  databases: string[]
  selectedDb: string
  collections: string[]
  selectedCollection: string
}

export interface ToolCallEvent {
  tool: string
  collection: string
  operation: string
  rows?: number
  scratchpadFile?: string
  correctionNote?: string
  error?: string
  stages?: number
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  toolCalls?: ToolCallEvent[]
  isStreaming?: boolean
  correctionNote?: string
}

export interface ChatSession {
  id: string
  title: string           // auto-set from first user message
  messages: ChatMessage[]
  sessionId: string       // wails session ID for scratchpad
  dbName: string
  collection: string
  createdAt: number
}

// One tab = one MongoDB connection, with multiple chat sessions
export interface ConnectionTab {
  connection: MongoConnection
  chatSessions: ChatSession[]
  activeChatId: string
}

interface AppState {
  serverUrl: string
  setServerUrl: (url: string) => void

  llmConfig: LLMConfig
  setLlmConfig: (c: LLMConfig) => void

  // Multi-connection tabs
  tabs: ConnectionTab[]
  activeTabIndex: number
  addTab: (conn: MongoConnection) => void
  removeTab: (index: number) => void
  setActiveTab: (index: number) => void

  // Active connection helpers (derived from activeTab)
  activeTab: () => ConnectionTab | null
  activeConnection: () => MongoConnection | null
  activeChatSession: () => ChatSession | null

  // Connection state setters (operate on the active tab)
  setSelectedDb: (db: string) => void
  setCollections: (cols: string[], db: string) => void
  setSelectedCollection: (col: string) => void

  // Chat session management
  newChatSession: () => void
  setActiveChatSession: (chatId: string) => void
  deleteChat: (chatId: string) => void
  addMessage: (m: ChatMessage) => void
  updateMessage: (id: string, patch: Partial<ChatMessage>) => void
  clearActiveChat: () => void
  setSessionId: (id: string) => void

  isSettingsOpen: boolean
  toggleSettings: () => void

  isConnecting: boolean
  setConnecting: (v: boolean) => void

  isLoadingCollections: boolean
  setLoadingCollections: (v: boolean) => void

  // For the "add new connection" flow
  showConnectionPanel: boolean
  openConnectionPanel: () => void
  closeConnectionPanel: () => void
}

const savedLLM = (): LLMConfig => {
  try {
    const raw = localStorage.getItem('mango-llm-config')
    return raw ? JSON.parse(raw) : { apiKey: '', baseUrl: '', model: 'Claude-Sonnet-4.6' }
  } catch {
    return { apiKey: '', baseUrl: '', model: 'Claude-Sonnet-4.6' }
  }
}

function makeEmptyChat(conn: MongoConnection): ChatSession {
  return {
    id: crypto.randomUUID(),
    title: 'New chat',
    messages: [],
    sessionId: '',
    dbName: conn.selectedDb,
    collection: conn.selectedCollection,
    createdAt: Date.now(),
  }
}

function patchActiveTab(tabs: ConnectionTab[], idx: number, patch: Partial<ConnectionTab>): ConnectionTab[] {
  return tabs.map((t, i) => i === idx ? { ...t, ...patch } : t)
}

function patchActiveChat(tab: ConnectionTab, chatId: string, patch: Partial<ChatSession>): ConnectionTab {
  return {
    ...tab,
    chatSessions: tab.chatSessions.map((s) => s.id === chatId ? { ...s, ...patch } : s),
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  serverUrl: localStorage.getItem('mango-server-url') ?? 'http://localhost:8787',
  setServerUrl: (url) => {
    localStorage.setItem('mango-server-url', url)
    set({ serverUrl: url })
  },

  llmConfig: savedLLM(),
  setLlmConfig: (c) => {
    localStorage.setItem('mango-llm-config', JSON.stringify(c))
    set({ llmConfig: c })
  },

  tabs: [],
  activeTabIndex: 0,

  addTab: (conn) => {
    const firstChat = makeEmptyChat(conn)
    const newTab: ConnectionTab = {
      connection: conn,
      chatSessions: [firstChat],
      activeChatId: firstChat.id,
    }
    set((s) => ({
      tabs: [...s.tabs, newTab],
      activeTabIndex: s.tabs.length,
      showConnectionPanel: false,
    }))
  },

  removeTab: (index) => {
    set((s) => {
      const newTabs = s.tabs.filter((_, i) => i !== index)
      const newIdx = Math.min(s.activeTabIndex, newTabs.length - 1)
      return { tabs: newTabs, activeTabIndex: Math.max(0, newIdx) }
    })
  },

  setActiveTab: (index) => set({ activeTabIndex: index }),

  activeTab: () => {
    const { tabs, activeTabIndex } = get()
    return tabs[activeTabIndex] ?? null
  },

  activeConnection: () => {
    const tab = get().activeTab()
    return tab?.connection ?? null
  },

  activeChatSession: () => {
    const tab = get().activeTab()
    if (!tab) return null
    return tab.chatSessions.find((s) => s.id === tab.activeChatId) ?? null
  },

  setSelectedDb: (db) =>
    set((s) => {
      const tab = s.tabs[s.activeTabIndex]
      if (!tab) return s
      return {
        tabs: patchActiveTab(s.tabs, s.activeTabIndex, {
          connection: { ...tab.connection, selectedDb: db, collections: [], selectedCollection: '' },
        }),
      }
    }),

  setCollections: (cols, db) =>
    set((s) => {
      const tab = s.tabs[s.activeTabIndex]
      if (!tab) return s
      return {
        tabs: patchActiveTab(s.tabs, s.activeTabIndex, {
          connection: { ...tab.connection, collections: cols, selectedDb: db, selectedCollection: cols[0] ?? '' },
        }),
      }
    }),

  setSelectedCollection: (col) =>
    set((s) => {
      const tab = s.tabs[s.activeTabIndex]
      if (!tab) return s
      const updatedTab = patchActiveChat(
        { ...tab, connection: { ...tab.connection, selectedCollection: col } },
        tab.activeChatId,
        {}
      )
      // Also start a new empty chat when switching collections
      const newChat = makeEmptyChat({ ...tab.connection, selectedCollection: col })
      return {
        tabs: patchActiveTab(s.tabs, s.activeTabIndex, {
          connection: { ...tab.connection, selectedCollection: col },
          chatSessions: [...updatedTab.chatSessions, newChat],
          activeChatId: newChat.id,
        }),
      }
    }),

  newChatSession: () =>
    set((s) => {
      const tab = s.tabs[s.activeTabIndex]
      if (!tab) return s
      const newChat = makeEmptyChat(tab.connection)
      return {
        tabs: patchActiveTab(s.tabs, s.activeTabIndex, {
          chatSessions: [...tab.chatSessions, newChat],
          activeChatId: newChat.id,
        }),
      }
    }),

  setActiveChatSession: (chatId) =>
    set((s) => ({
      tabs: patchActiveTab(s.tabs, s.activeTabIndex, { activeChatId: chatId }),
    })),

  deleteChat: (chatId) =>
    set((s) => {
      const tab = s.tabs[s.activeTabIndex]
      if (!tab) return s
      // Must keep at least one chat session
      if (tab.chatSessions.length <= 1) {
        // Clear it instead of deleting
        const newChat = makeEmptyChat(tab.connection)
        return {
          tabs: patchActiveTab(s.tabs, s.activeTabIndex, {
            chatSessions: [newChat],
            activeChatId: newChat.id,
          }),
        }
      }
      const remaining = tab.chatSessions.filter((c) => c.id !== chatId)
      const newActiveId = tab.activeChatId === chatId
        ? remaining[remaining.length - 1].id
        : tab.activeChatId
      return {
        tabs: patchActiveTab(s.tabs, s.activeTabIndex, {
          chatSessions: remaining,
          activeChatId: newActiveId,
        }),
      }
    }),

  addMessage: (m) =>
    set((s) => {
      const tab = s.tabs[s.activeTabIndex]
      if (!tab) return s
      const chat = tab.chatSessions.find((c) => c.id === tab.activeChatId)
      if (!chat) return s
      // Auto-title from first user message
      const isFirst = chat.messages.length === 0 && m.role === 'user'
      const title = isFirst ? m.content.slice(0, 40) : chat.title
      return {
        tabs: patchActiveTab(s.tabs, s.activeTabIndex,
          patchActiveChat(tab, tab.activeChatId, {
            messages: [...chat.messages, m],
            title,
          })
        ),
      }
    }),

  updateMessage: (id, patch) =>
    set((s) => {
      const tab = s.tabs[s.activeTabIndex]
      if (!tab) return s
      const chat = tab.chatSessions.find((c) => c.id === tab.activeChatId)
      if (!chat) return s
      return {
        tabs: patchActiveTab(s.tabs, s.activeTabIndex,
          patchActiveChat(tab, tab.activeChatId, {
            messages: chat.messages.map((m) => m.id === id ? { ...m, ...patch } : m),
          })
        ),
      }
    }),

  clearActiveChat: () =>
    set((s) => {
      const tab = s.tabs[s.activeTabIndex]
      if (!tab) return s
      const newChat = makeEmptyChat(tab.connection)
      return {
        tabs: patchActiveTab(s.tabs, s.activeTabIndex, {
          chatSessions: [...tab.chatSessions, newChat],
          activeChatId: newChat.id,
        }),
      }
    }),

  setSessionId: (wailsSessionId) =>
    set((s) => {
      const tab = s.tabs[s.activeTabIndex]
      if (!tab) return s
      return {
        tabs: patchActiveTab(s.tabs, s.activeTabIndex,
          patchActiveChat(tab, tab.activeChatId, { sessionId: wailsSessionId })
        ),
      }
    }),

  isSettingsOpen: false,
  toggleSettings: () => set((s) => ({ isSettingsOpen: !s.isSettingsOpen })),

  isConnecting: false,
  setConnecting: (isConnecting) => set({ isConnecting }),

  isLoadingCollections: false,
  setLoadingCollections: (isLoadingCollections) => set({ isLoadingCollections }),

  showConnectionPanel: true,
  openConnectionPanel: () => set({ showConnectionPanel: true }),
  closeConnectionPanel: () => set({ showConnectionPanel: false }),
}))
