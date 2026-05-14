import { useState, useEffect } from 'react'
import { useAppStore } from '../store/appStore'
import { useMongo } from '../hooks/useMongo'

export function ConnectionPanel() {
  const { isConnecting, toggleSettings, llmConfig, closeConnectionPanel, tabs, serverUrl } = useAppStore()
  const { connect } = useMongo()
  const [uri, setUri] = useState('')
  const [dbName, setDbName] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [error, setError] = useState('')
  const [serverOk, setServerOk] = useState<boolean | null>(null)

  const hasLLMConfig = Boolean(llmConfig.apiKey && llmConfig.baseUrl)

  // Poll backend health
  useEffect(() => {
    let cancelled = false
    const check = async () => {
      try {
        const res = await fetch(`${serverUrl}/health`, { signal: AbortSignal.timeout(2000) })
        if (!cancelled) setServerOk(res.ok)
      } catch {
        if (!cancelled) setServerOk(false)
      }
    }
    check()
    const id = setInterval(check, 5000)
    return () => { cancelled = true; clearInterval(id) }
  }, [serverUrl])

  const handleConnect = async () => {
    if (!uri.trim()) { setError('Please enter a MongoDB connection URI'); return }
    if (!hasLLMConfig) { setError('Configure LLM settings first'); return }
    setError('')
    try {
      await connect(uri.trim(), dbName.trim())
    } catch (e) {
      setError(String(e))
    }
  }

  const examples = [
    'mongodb://localhost:27017',
    'mongodb+srv://user:pass@cluster.mongodb.net/mydb',
    'mongodb://user:pass@host:27017/mydb?authSource=admin',
  ]

  return (
    <div className="flex flex-col items-center justify-center h-full bg-slate-950 px-4 relative">
      {/* Back button if there are already open connections */}
      {tabs.length > 0 && (
        <button
          onClick={closeConnectionPanel}
          className="absolute top-4 left-4 flex items-center gap-2 btn-ghost"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back
        </button>
      )}

      {/* Logo */}
      <div className="mb-8 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-700 mb-4 shadow-lg shadow-violet-900/50">
          <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-slate-100">Mango Desktop</h1>
        <p className="text-slate-400 text-sm mt-1">Natural language queries for any MongoDB database</p>
      </div>

      <div className="card w-full max-w-lg p-6 space-y-4">
        {/* Server status */}
        <div className={`flex items-center gap-2 p-3 rounded-lg text-sm border ${
          serverOk === null
            ? 'bg-slate-800/40 border-slate-700/40 text-slate-400'
            : serverOk
            ? 'bg-emerald-950/40 border-emerald-700/40 text-emerald-300'
            : 'bg-red-950/40 border-red-700/40 text-red-300'
        }`}>
          <div className={`w-2 h-2 rounded-full flex-shrink-0 ${
            serverOk === null ? 'bg-slate-500' : serverOk ? 'bg-emerald-400' : 'bg-red-400'
          }`} />
          {serverOk === null && 'Checking backend server…'}
          {serverOk === true && `Backend server connected (${serverUrl})`}
          {serverOk === false && (
            <span>
              Backend server offline —{' '}
              run <code className="font-mono text-xs text-red-200">go run ./cmd/server</code> then{' '}
              <button onClick={toggleSettings} className="underline hover:text-red-200 font-medium">check Settings</button>
            </span>
          )}
        </div>

        {!hasLLMConfig && (
          <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-950/40 border border-amber-700/40 text-amber-300 text-sm">
            <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>
              Configure your LLM API key first.{' '}
              <button onClick={toggleSettings} className="underline hover:text-amber-200 font-medium">Open Settings</button>
            </span>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">
            MongoDB Connection URI
          </label>
          <input
            className="input-base font-mono text-xs"
            placeholder="mongodb://localhost:27017"
            value={uri}
            onChange={(e) => setUri(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleConnect()}
          />
        </div>

        <button
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="text-xs text-slate-500 hover:text-slate-300 flex items-center gap-1 transition-colors"
        >
          <svg className={`w-3 h-3 transition-transform ${showAdvanced ? 'rotate-90' : ''}`}
            fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
          Advanced options
        </button>

        {showAdvanced && (
          <div className="animate-fade-in">
            <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">
              Database Name <span className="text-slate-600 normal-case">(optional)</span>
            </label>
            <input className="input-base" placeholder="mydb" value={dbName} onChange={(e) => setDbName(e.target.value)} />
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-red-950/40 border border-red-700/40 text-red-300 text-sm animate-fade-in">
            {error}
          </div>
        )}

        <button onClick={handleConnect} disabled={isConnecting || !uri.trim()} className="btn-primary w-full flex items-center justify-center gap-2">
          {isConnecting ? (
            <>
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Connecting...
            </>
          ) : (
            <>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              Connect
            </>
          )}
        </button>
      </div>

      <div className="mt-6 w-full max-w-lg">
        <p className="text-xs text-slate-600 mb-2 uppercase tracking-wider">Example URIs</p>
        {examples.map((ex) => (
          <button key={ex} onClick={() => setUri(ex)}
            className="w-full text-left text-xs font-mono text-slate-500 hover:text-violet-400
                       hover:bg-violet-500/5 px-3 py-1.5 rounded-lg transition-colors truncate block">
            {ex}
          </button>
        ))}
      </div>

      <button onClick={toggleSettings} className="fixed top-4 right-4 p-2 text-slate-500 hover:text-slate-300 hover:bg-slate-800 rounded-lg transition-colors">
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
            d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      </button>
    </div>
  )
}
