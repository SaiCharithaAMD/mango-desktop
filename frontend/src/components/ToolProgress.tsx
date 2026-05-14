import { ToolCallEvent } from '../store/appStore'

interface Props {
  toolCalls: ToolCallEvent[]
  isStreaming: boolean
}

const toolIcon = (tool: string) =>
  tool === 'MongoQuery' ? (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
    </svg>
  ) : (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  )

export function ToolProgress({ toolCalls, isStreaming }: Props) {
  return (
    <div className="space-y-1.5 mb-4">
      {/* Thinking indicator */}
      {isStreaming && toolCalls.length === 0 && (
        <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-slate-800 border border-slate-700/60">
          <div className="flex gap-1">
            {[0, 1, 2].map((i) => (
              <span key={i} className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse"
                style={{ animationDelay: `${i * 180}ms` }} />
            ))}
          </div>
          <span className="text-xs text-slate-400">Thinking…</span>
        </div>
      )}

      {toolCalls.map((tc, i) => {
        const isDone = tc.rows !== undefined || tc.error !== undefined
        const hasError = Boolean(tc.error)
        const isAggregate = tc.tool === 'MongoAggregate'

        return (
          <div key={i}
            className={`flex items-start gap-3 px-3 py-2.5 rounded-lg border text-xs
              ${hasError
                ? 'bg-red-950/20 border-red-800/40'
                : isDone
                ? 'bg-slate-800/80 border-slate-700/50'
                : 'bg-slate-800/50 border-slate-700/40'}`}
          >
            {/* Status dot */}
            <div className={`mt-0.5 flex-shrink-0
              ${hasError ? 'text-red-400' : isDone ? 'text-emerald-400' : 'text-violet-400'}`}>
              {!isDone ? (
                <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : hasError ? (
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              )}
            </div>

            {/* Label */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`inline-flex items-center gap-1 font-medium ${isAggregate ? 'text-indigo-300' : 'text-violet-300'}`}>
                  {toolIcon(tc.tool)}
                  {tc.tool}
                </span>
                <span className="text-slate-500">·</span>
                <span className="font-mono text-slate-200">{tc.collection}</span>
                {tc.operation && tc.operation !== 'aggregate' && (
                  <span className="text-slate-500 font-mono">· {tc.operation}</span>
                )}
                {tc.stages !== undefined && (
                  <span className="text-slate-500">· {tc.stages} stages</span>
                )}
              </div>

              {/* Result badges */}
              {isDone && !hasError && (
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  {tc.rows !== undefined && (
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-[11px]
                      ${tc.rows === 0
                        ? 'bg-amber-900/30 text-amber-300 border border-amber-700/30'
                        : 'bg-emerald-900/30 text-emerald-300 border border-emerald-700/30'}`}>
                      {tc.rows === 0 ? '0 results' : `${tc.rows} ${tc.rows === 1 ? 'row' : 'rows'}`}
                    </span>
                  )}
                  {tc.correctionNote && (
                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 bg-amber-900/30 text-amber-300 border border-amber-700/30 font-medium text-[11px]">
                      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      auto-corrected
                    </span>
                  )}
                  {tc.scratchpadFile && (
                    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 bg-slate-700/60 text-slate-400 border border-slate-600/40 text-[11px]">
                      saved to disk
                    </span>
                  )}
                </div>
              )}

              {hasError && (
                <p className="mt-1 text-red-400 text-[11px] leading-relaxed">{tc.error}</p>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
