import { useAppStore } from '../store/appStore'

export function useMongo() {
  const {
    serverUrl,
    llmConfig, addTab, removeTab, setActiveTab,
    activeConnection,
    setCollections, setSelectedCollection,
    setConnecting, setLoadingCollections,
    tabs, activeTabIndex,
    newChatSession,
  } = useAppStore()

  const api = (path: string) => `${serverUrl}${path}`

  const connect = async (uri: string, dbName: string) => {
    setConnecting(true)
    try {
      const res = await fetch(api('/connect'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uri, dbName }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }))
        throw new Error(err.error ?? res.statusText)
      }
      const result: { connectionId: string; dbName: string; databases: string[] } = await res.json()

      // Push LLM settings to the server for this connection
      await fetch(api('/settings'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectionId: result.connectionId,
          apiKey: llmConfig.apiKey,
          baseUrl: llmConfig.baseUrl,
          model: llmConfig.model,
        }),
      })

      const colRes = await fetch(api(`/collections?connectionId=${result.connectionId}&dbName=${result.dbName}`))
      const cols: string[] = colRes.ok ? await colRes.json() : []

      addTab({
        connectionId: result.connectionId,
        uri,
        dbName: result.dbName,
        databases: result.databases,
        selectedDb: result.dbName,
        collections: cols,
        selectedCollection: cols[0] ?? '',
      })
    } finally {
      setConnecting(false)
    }
  }

  const disconnect = async (tabIndex?: number) => {
    const idx = tabIndex ?? useAppStore.getState().activeTabIndex
    const tab = useAppStore.getState().tabs[idx]
    if (tab) {
      try {
        await fetch(api(`/disconnect?connectionId=${tab.connection.connectionId}`), { method: 'DELETE' })
      } catch { /* ignore */ }
    }
    removeTab(idx)
    if (useAppStore.getState().tabs.length === 0) {
      useAppStore.getState().openConnectionPanel()
    }
  }

  const selectDb = async (db: string) => {
    const conn = activeConnection()
    if (!conn) return
    setLoadingCollections(true)
    try {
      const res = await fetch(api(`/collections?connectionId=${conn.connectionId}&dbName=${db}`))
      const cols: string[] = res.ok ? await res.json() : []
      setCollections(cols, db)
    } finally {
      setLoadingCollections(false)
    }
  }

  const selectCollection = (col: string) => setSelectedCollection(col)

  const getSchemaFields = async (collection: string): Promise<string[]> => {
    const conn = activeConnection()
    if (!conn) return []
    const res = await fetch(api(`/schema-fields?connectionId=${conn.connectionId}&dbName=${conn.selectedDb}&collection=${encodeURIComponent(collection)}`))
    return res.ok ? res.json() : []
  }

  const getSampleDocs = async (collection: string): Promise<Record<string, unknown>[]> => {
    const conn = activeConnection()
    if (!conn) return []
    const res = await fetch(api(`/sample-docs?connectionId=${conn.connectionId}&dbName=${conn.selectedDb}&collection=${encodeURIComponent(collection)}`))
    return res.ok ? res.json() : []
  }

  // Push updated LLM settings to the server for the active connection
  const pushSettingsToServer = async (connectionId: string, apiKey: string, baseUrl: string, model: string) => {
    await fetch(api('/settings'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId, apiKey, baseUrl, model }),
    })
  }

  return {
    connect, disconnect, selectDb, selectCollection,
    getSchemaFields, getSampleDocs, newChatSession, pushSettingsToServer,
    tabs, activeTabIndex, setActiveTab,
  }
}
