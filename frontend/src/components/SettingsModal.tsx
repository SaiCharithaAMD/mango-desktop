import { useState } from 'react'
import { useAppStore } from '../store/appStore'
import { useMongo } from '../hooks/useMongo'

export function SettingsModal() {
  const { llmConfig, setLlmConfig, toggleSettings, activeConnection, serverUrl, setServerUrl } = useAppStore()
  const { pushSettingsToServer } = useMongo()
  const conn = activeConnection()

  const [form, setForm] = useState(llmConfig)
  const [srvUrl, setSrvUrl] = useState(serverUrl)
  const [showKey, setShowKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const save = async () => {
    setSaving(true)
    setLlmConfig(form)
    setServerUrl(srvUrl)
    if (conn) {
      try {
        await pushSettingsToServer(conn.connectionId, form.apiKey, form.baseUrl, form.model)
      } catch { /* ignore — server may not be running yet */ }
    }
    setSaving(false)
    setSaved(true)
    setTimeout(() => { setSaved(false); toggleSettings() }, 800)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className="card w-full max-w-md mx-4 p-6 animate-slide-up">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-semibold text-slate-100">Settings</h2>
          <button onClick={toggleSettings} className="btn-ghost p-1.5">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-4">
          {/* Server URL */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">Backend Server URL</label>
            <input
              className="input-base font-mono"
              placeholder="http://localhost:8787"
              value={srvUrl}
              onChange={(e) => setSrvUrl(e.target.value)}
            />
            <p className="text-xs text-slate-500 mt-1">
              Run <code className="text-violet-400">go run ./cmd/server</code> in a terminal, then connect here
            </p>
          </div>

          {/* LLM Base URL */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">LLM Base URL</label>
            <input
              className="input-base"
              placeholder="https://api.openai.com/v1"
              value={form.baseUrl}
              onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
            />
            <p className="text-xs text-slate-500 mt-1">OpenAI-compatible endpoint (e.g. https://llm-api.amd.com/api/v1)</p>
          </div>

          {/* API Key */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">API Key</label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                className="input-base font-mono pr-10"
                placeholder="Your subscription / API key"
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
                title={showKey ? 'Hide key' : 'Show key'}
              >
                {showKey ? (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                )}
              </button>
            </div>
            {showKey && form.apiKey && (
              <p className="text-xs text-amber-400/80 mt-1">⚠ Key is visible — hide when done</p>
            )}
          </div>

          {/* Model */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">Model</label>
            <input
              className="input-base font-mono"
              placeholder="Claude-Sonnet-4.6"
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
            />
          </div>
        </div>

        <div className="flex gap-3 mt-6">
          <button onClick={toggleSettings} className="btn-ghost flex-1">Cancel</button>
          <button onClick={save} disabled={saving} className="btn-primary flex-1">
            {saved ? '✓ Saved' : saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>
    </div>
  )
}
