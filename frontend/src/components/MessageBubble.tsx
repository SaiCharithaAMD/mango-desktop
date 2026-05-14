import { useState } from 'react'
import { ChatMessage } from '../store/appStore'
import { ToolProgress } from './ToolProgress'
import { ResultRenderer } from './ResultRenderer'

interface Props {
  message: ChatMessage
}

export function MessageBubble({ message }: Props) {
  const isUser = message.role === 'user'
  // Tool steps are collapsed by default once the answer arrives; expanded while streaming
  const [stepsOpen, setStepsOpen] = useState(false)

  if (isUser) {
    return (
      <div className="flex justify-end animate-slide-up select-none">
        <div className="max-w-[72%] px-4 py-3 rounded-2xl rounded-tr-sm
                        bg-gradient-to-br from-violet-600 to-indigo-700
                        text-white text-sm leading-relaxed shadow-lg shadow-violet-900/30 select-text">
          {message.content}
        </div>
      </div>
    )
  }

  const hasToolCalls = message.toolCalls && message.toolCalls.length > 0
  // Show steps inline while streaming; collapse when done
  const showStepsInline = message.isStreaming && hasToolCalls

  return (
    <div className="animate-slide-up">
      <div className="rounded-xl border border-slate-700/60 bg-slate-900/70 shadow-sm overflow-hidden">

        {/* ── Thinking dots (streaming, no calls yet) ── */}
        {message.isStreaming && !hasToolCalls && !message.content && (
          <div className="px-4 py-3 flex items-center gap-2">
            {[0, 1, 2].map((i) => (
              <span key={i} className="w-2 h-2 rounded-full bg-violet-500 animate-pulse"
                style={{ animationDelay: `${i * 200}ms` }} />
            ))}
          </div>
        )}

        {/* ── Tool steps: inline while streaming ── */}
        {showStepsInline && (
          <div className="px-4 pt-3 pb-1 border-b border-slate-700/40 bg-slate-800/40">
            <ToolProgress toolCalls={message.toolCalls!} isStreaming />
          </div>
        )}

        {/* ── Generating spinner (streaming + calls + no content yet) ── */}
        {message.isStreaming && hasToolCalls && !message.content && (
          <div className="px-4 py-3 flex items-center gap-2 text-xs text-slate-500">
            <svg className="w-3.5 h-3.5 animate-spin text-violet-400" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            Generating answer…
          </div>
        )}

        {/* ── Answer ── */}
        {message.content && (
          <div className="px-4 py-4 select-text">
            {message.isStreaming ? (
              <div className="text-sm text-slate-300 leading-relaxed">
                {message.content}
                <span className="inline-block w-0.5 h-[1.1em] bg-violet-400 ml-0.5 align-text-bottom animate-pulse" />
              </div>
            ) : (
              <ResultRenderer
                content={message.content}
                toolCalls={message.toolCalls}
                correctionNote={message.correctionNote}
              />
            )}
          </div>
        )}

        {/* ── Collapsible steps toggle (only after answer arrives) ── */}
        {!message.isStreaming && hasToolCalls && (
          <>
            <div className="border-t border-slate-800/60" />
            <button
              onClick={() => setStepsOpen(v => !v)}
              className="w-full flex items-center gap-2 px-4 py-2 text-[11px] text-slate-600 hover:text-slate-400 hover:bg-slate-800/30 transition-colors select-none"
            >
              <svg className={`w-3 h-3 transition-transform ${stepsOpen ? 'rotate-90' : ''}`}
                fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
              {message.toolCalls!.length} query {message.toolCalls!.length === 1 ? 'step' : 'steps'}
            </button>

            {stepsOpen && (
              <div className="px-4 pb-3 bg-slate-800/30 animate-fade-in">
                <ToolProgress toolCalls={message.toolCalls!} isStreaming={false} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
