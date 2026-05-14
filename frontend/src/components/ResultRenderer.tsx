import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Components } from 'react-markdown'
import { ToolCallEvent } from '../store/appStore'

interface Props {
  content: string
  toolCalls?: ToolCallEvent[]
  correctionNote?: string
}

// Custom markdown components for a polished look
const mdComponents: Components = {
  // Tables with borders, alternating rows, sticky header
  table: ({ children }) => (
    <div className="overflow-x-auto rounded-lg border border-slate-700/60 my-3">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-slate-700/70">{children}</thead>
  ),
  th: ({ children }) => (
    <th className="px-4 py-2.5 text-left text-xs font-semibold text-slate-300 uppercase tracking-wider border-b border-slate-600/60 whitespace-nowrap">
      {children}
    </th>
  ),
  tbody: ({ children }) => (
    <tbody className="divide-y divide-slate-700/40">{children}</tbody>
  ),
  tr: ({ children }) => (
    <tr className="hover:bg-violet-500/5 transition-colors">{children}</tr>
  ),
  td: ({ children }) => (
    <td className="px-4 py-2.5 text-slate-300 text-sm">{children}</td>
  ),

  // Headings
  h1: ({ children }) => <h1 className="text-lg font-semibold text-slate-100 mt-4 mb-2 first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="text-base font-semibold text-slate-100 mt-3 mb-1.5 first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="text-sm font-semibold text-slate-200 mt-2 mb-1 first:mt-0">{children}</h3>,

  // Paragraphs and text
  p: ({ children }) => <p className="text-slate-300 text-sm leading-relaxed mb-2 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-slate-100">{children}</strong>,
  em: ({ children }) => <em className="italic text-slate-300">{children}</em>,

  // Lists
  ul: ({ children }) => <ul className="list-disc list-inside space-y-1 mb-2 text-slate-300 text-sm">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal list-inside space-y-1 mb-2 text-slate-300 text-sm">{children}</ol>,
  li: ({ children }) => <li className="text-slate-300 text-sm">{children}</li>,

  // Code
  code: ({ children, className }) => {
    const isBlock = className?.startsWith('language-')
    if (isBlock) {
      return (
        <code className="block bg-slate-800 rounded-md p-3 text-xs font-mono text-violet-200 overflow-x-auto whitespace-pre">
          {children}
        </code>
      )
    }
    return (
      <code className="bg-slate-700/70 text-violet-300 text-xs font-mono px-1.5 py-0.5 rounded">
        {children}
      </code>
    )
  },
  pre: ({ children }) => <pre className="my-2">{children}</pre>,

  // Blockquote
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-violet-500/60 pl-3 my-2 text-slate-400 italic text-sm">
      {children}
    </blockquote>
  ),

  // Horizontal rule
  hr: () => <hr className="border-slate-700/60 my-3" />,
}

export function ResultRenderer({ content, toolCalls = [], correctionNote }: Props) {
  const [expandedRaw, setExpandedRaw] = useState(false)

  const lastTool = toolCalls[toolCalls.length - 1]
  const totalRows = lastTool?.rows
  const hasRows = totalRows !== undefined && totalRows > 0

  return (
    <div className="space-y-3">
      {/* Correction note */}
      {correctionNote && (
        <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-lg bg-amber-950/25 border border-amber-700/35 text-xs text-amber-200">
          <svg className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          <span>{correctionNote}</span>
        </div>
      )}

      {/* Summary chips row */}
      {lastTool && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-900/40 text-violet-200 border border-violet-700/30 text-xs font-medium font-mono">
            {lastTool.collection}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-700/50 text-slate-300 border border-slate-600/30 text-xs font-medium">
            {lastTool.operation || 'aggregate'}
          </span>
          {totalRows !== undefined && (
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border
              ${hasRows
                ? 'bg-emerald-900/30 text-emerald-200 border-emerald-700/30'
                : 'bg-amber-900/30 text-amber-200 border-amber-700/30'}`}>
              {totalRows} {totalRows === 1 ? 'result' : 'results'}
            </span>
          )}
        </div>
      )}

      {/* Divider before answer */}
      {lastTool && <div className="border-t border-slate-700/40" />}

      {/* Main answer */}
      <div className="text-sm leading-relaxed">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
          {content || ''}
        </ReactMarkdown>
      </div>

      {/* Query details expander */}
      {toolCalls.length > 0 && (
        <div className="pt-1">
          <button
            onClick={() => setExpandedRaw(!expandedRaw)}
            className="flex items-center gap-1.5 text-[11px] text-slate-600 hover:text-slate-400 transition-colors"
          >
            <svg className={`w-3 h-3 transition-transform ${expandedRaw ? 'rotate-90' : ''}`}
              fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            Query details
          </button>
          {expandedRaw && (
            <div className="mt-2 p-3 rounded-lg bg-slate-800/60 border border-slate-700/40 animate-fade-in">
              <pre className="text-[11px] text-slate-400 overflow-x-auto whitespace-pre-wrap font-mono leading-relaxed">
                {JSON.stringify(toolCalls, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
