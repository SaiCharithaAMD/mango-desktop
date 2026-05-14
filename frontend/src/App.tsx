import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStore } from './store/appStore'
import { useMongo } from './hooks/useMongo'
import { ConnectionPanel } from './components/ConnectionPanel'
import { DatabaseTree } from './components/DatabaseTree'
import { ChatPanel } from './components/ChatPanel'
import { SettingsModal } from './components/SettingsModal'

declare const window: Window & {
  go?: { main: { App: { GetServerURL: () => Promise<string> } } }
}

const SIDEBAR_MIN = 200
const SIDEBAR_MAX = 480
const SIDEBAR_DEFAULT = 288

export default function App() {
  const { tabs, activeTabIndex, isSettingsOpen, showConnectionPanel, openConnectionPanel, setServerUrl } = useAppStore()
  const { setActiveTab, disconnect } = useMongo()

  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT)
  const dragging = useRef(false)
  const startX = useRef(0)
  const startWidth = useRef(SIDEBAR_DEFAULT)

  // On startup, ask the Wails shell for the server URL.
  useEffect(() => {
    if (window.go?.main?.App?.GetServerURL) {
      window.go.main.App.GetServerURL().then((url) => {
        if (url) setServerUrl(url)
      }).catch(() => {/* ignore */})
    }
  }, [setServerUrl])

  // Sync CSS variable whenever sidebarWidth changes
  useEffect(() => {
    document.documentElement.style.setProperty('--sidebar-width', `${sidebarWidth}px`)
  }, [sidebarWidth])

  const onDragStart = useCallback((e: React.MouseEvent) => {
    dragging.current = true
    startX.current = e.clientX
    startWidth.current = sidebarWidth
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [sidebarWidth])

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragging.current) return
      const delta = e.clientX - startX.current
      const next = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, startWidth.current + delta))
      setSidebarWidth(next)
    }
    const onUp = () => {
      if (!dragging.current) return
      dragging.current = false
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [])

  const hasTabs = tabs.length > 0

  return (
    <div className="h-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Connection tab bar */}
      {hasTabs && (
        <div className="flex items-center bg-slate-900 border-b border-slate-800 px-2 flex-shrink-0 overflow-x-auto select-none">
          {tabs.map((tab, i) => {
            const isActive = i === activeTabIndex && !showConnectionPanel
            const host = (() => {
              try {
                const url = tab.connection.uri.replace(/^mongodb(\+srv)?:\/\//, 'http://')
                return new URL(url).hostname.replace(/^.*@/, '')
              } catch { return tab.connection.uri.slice(0, 20) }
            })()

            return (
              <div key={tab.connection.connectionId}
                className={`flex items-center gap-2 px-3 py-2 cursor-pointer flex-shrink-0 border-b-2 transition-colors group
                  ${isActive
                    ? 'border-violet-500 text-slate-100 bg-slate-950/40'
                    : 'border-transparent text-slate-500 hover:text-slate-300 hover:bg-slate-800/40'}`}
                onClick={() => { setActiveTab(i); useAppStore.getState().closeConnectionPanel() }}>
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 flex-shrink-0" />
                <span className="text-xs font-mono truncate max-w-[140px]">{host}</span>
                <span className="text-xs text-slate-600 hidden group-hover:block flex-shrink-0">
                  {tab.connection.selectedDb}
                </span>
                <button
                  onClick={(e) => { e.stopPropagation(); disconnect(i) }}
                  className="ml-1 opacity-0 group-hover:opacity-100 text-slate-600 hover:text-red-400 transition-all rounded p-0.5"
                  title="Disconnect"
                >
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )
          })}

          <button
            onClick={openConnectionPanel}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs flex-shrink-0 transition-colors border-b-2
              ${showConnectionPanel
                ? 'border-violet-500 text-violet-300 bg-slate-950/40'
                : 'border-transparent text-slate-600 hover:text-slate-300 hover:bg-slate-800/40'}`}
            title="Add new connection"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            New connection
          </button>
        </div>
      )}

      {/* Main content */}
      {!hasTabs || showConnectionPanel ? (
        <div className="flex-1 overflow-hidden">
          <ConnectionPanel />
        </div>
      ) : (
        <div className="flex flex-1 overflow-hidden">
          <DatabaseTree />

          {/* Drag handle */}
          <div
            onMouseDown={onDragStart}
            className="relative w-[5px] flex-shrink-0 cursor-col-resize select-none group"
            title="Drag to resize sidebar"
          >
            {/* Always-visible divider line */}
            <div className="absolute inset-y-0 left-[2px] w-px bg-slate-700 group-hover:bg-violet-500/70 transition-colors" />
            {/* Wider invisible hit area + hover highlight */}
            <div className="absolute inset-y-0 inset-x-0 group-hover:bg-violet-500/10 transition-colors" />
            {/* Grip dots at center */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col gap-[3px] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
              {[0,1,2,3,4].map(i => (
                <div key={i} className="w-[3px] h-[3px] rounded-full bg-violet-400" />
              ))}
            </div>
          </div>

          <ChatPanel />
        </div>
      )}

      {isSettingsOpen && <SettingsModal />}
    </div>
  )
}
