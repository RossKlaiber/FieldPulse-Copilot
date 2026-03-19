'use client'

import { useState, useRef, useEffect } from 'react'
import { useScheduleStore } from '@/store/schedule-store'
import { processCopilotMessage } from '@/lib/copilot'
import { CopilotMessage, CopilotResponse } from '@/lib/types'

function parseMarkdownSections(message: string) {
  const sections: { label: string; content: string }[] = []
  const lines = message.split('\n')
  let currentLabel = ''
  let currentContent: string[] = []

  for (const line of lines) {
    // Match formats: **WORD:** ... OR **WORD** (pending confirmation): ...
    const headerMatch = line.match(/^\*\*(\w+):?\*\*\s*(?:\(pending confirmation\))?\s*:?\s*(.*)/)
    if (headerMatch) {
      if (currentLabel) {
        sections.push({ label: currentLabel, content: currentContent.join('\n').trim() })
      }
      currentLabel = headerMatch[1]
      currentContent = headerMatch[2] ? [headerMatch[2]] : []
    } else {
      currentContent.push(line)
    }
  }
  if (currentLabel) {
    sections.push({ label: currentLabel, content: currentContent.join('\n').trim() })
  }

  return sections.length > 0 ? sections : null
}

const sectionStyles: Record<string, string> = {
  UNDERSTANDING: 'bg-gray-50 border-gray-200',
  ANALYSIS: 'bg-blue-50 border-blue-200',
  RECOMMENDATION: 'bg-green-50 border-green-200',
  ACTION: 'bg-purple-50 border-purple-200',
}

const sectionIcons: Record<string, string> = {
  UNDERSTANDING: '🎯',
  ANALYSIS: '📊',
  RECOMMENDATION: '💡',
  ACTION: '📋',
}

export function CopilotPanel() {
  const [input, setInput] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messages = useScheduleStore((s) => s.copilotMessages)
  const loading = useScheduleStore((s) => s.copilotLoading)
  const addMessage = useScheduleStore((s) => s.addCopilotMessage)
  const setCopilotLoading = useScheduleStore((s) => s.setCopilotLoading)
  const technicians = useScheduleStore((s) => s.technicians)
  const committedJobs = useScheduleStore((s) => s.committedJobs)
  const unscheduledJobs = useScheduleStore((s) => s.unscheduledJobs)
  const setPreview = useScheduleStore((s) => s.setPreview)
  const applyPreview = useScheduleStore((s) => s.applyPreview)
  const discardPreview = useScheduleStore((s) => s.discardPreview)
  const markTechSick = useScheduleStore((s) => s.markTechSick)
  const preview = useScheduleStore((s) => s.previewProposal)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async () => {
    const text = input.trim()
    if (!text || loading) return

    setInput('')

    // Add user message
    const userMsg: CopilotMessage = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    }
    addMessage(userMsg)

    setCopilotLoading(true)

    // Small delay for UI feel
    await new Promise((r) => setTimeout(r, 400))

    // Get current state fresh
    const currentTechs = useScheduleStore.getState().technicians
    const currentJobs = useScheduleStore.getState().committedJobs
    const currentUnsched = useScheduleStore.getState().unscheduledJobs

    // Check for sick day intent to also update tech status
    const lower = text.toLowerCase()
    if (lower.includes('sick') || lower.includes('called in')) {
      const sickTech = currentTechs.find((t) =>
        lower.includes(t.name.toLowerCase()) || lower.includes(t.name.split(' ')[0].toLowerCase())
      )
      if (sickTech && sickTech.status !== 'sick') {
        markTechSick(sickTech.id)
      }
    }

    // Process through copilot engine
    // Use freshest state after potential sick marking
    const freshTechs = useScheduleStore.getState().technicians
    const response = processCopilotMessage(text, freshTechs, currentJobs, currentUnsched)

    // Add assistant message
    const assistantMsg: CopilotMessage = {
      id: `msg-${Date.now()}-resp`,
      role: 'assistant',
      content: response.dispatcherMessage,
      timestamp: Date.now(),
      response,
    }
    addMessage(assistantMsg)

    // If there's a preview, set it
    if (response.preview && response.status === 'ready_for_preview') {
      setPreview(response.preview)
    }

    setCopilotLoading(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b border-gray-200 bg-gradient-to-r from-blue-600 to-blue-700 rounded-t-lg">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-green-400" />
          <h2 className="text-white font-semibold text-sm">Copilot</h2>
          <span className="text-blue-200 text-xs ml-auto">Mock AI</span>
        </div>
        <p className="text-blue-200 text-xs mt-0.5">AI Dispatch Assistant</p>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
        {messages.length === 0 && (
          <div className="text-center py-8">
            <div className="text-3xl mb-2">🤖</div>
            <p className="text-sm text-gray-500 font-medium">Copilot Ready</p>
            <p className="text-xs text-gray-400 mt-1 max-w-xs mx-auto">
              Try: &quot;Jake called in sick today. Move his stuff around but keep the Williams install.&quot;
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id}>
            {msg.role === 'user' ? (
              <div className="flex justify-end">
                <div className="bg-blue-600 text-white rounded-lg rounded-br-sm px-3 py-2 max-w-[85%] text-sm">
                  {msg.content}
                </div>
              </div>
            ) : (
              <div className="flex justify-start">
                <div className="max-w-full w-full">
                  <AssistantMessage message={msg} />
                </div>
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-100 rounded-lg px-3 py-2 text-sm text-gray-500">
              <span className="inline-flex gap-1">
                <span className="animate-bounce delay-0">·</span>
                <span className="animate-bounce" style={{ animationDelay: '0.1s' }}>·</span>
                <span className="animate-bounce" style={{ animationDelay: '0.2s' }}>·</span>
              </span>
              Analyzing schedule...
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Action buttons when preview is active */}
      {preview && (
        <div className="px-4 py-2 border-t border-gray-100 flex gap-2">
          <button
            onClick={applyPreview}
            className="flex-1 text-sm py-2 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700"
          >
            Accept
          </button>
          <button
            onClick={() => {
              discardPreview()
            }}
            className="flex-1 text-sm py-2 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 font-medium hover:bg-amber-100"
          >
            Modify
          </button>
          <button
            onClick={discardPreview}
            className="flex-1 text-sm py-2 rounded-lg bg-red-50 text-red-600 border border-red-200 font-medium hover:bg-red-100"
          >
            Reject
          </button>
        </div>
      )}

      {/* Input */}
      <div className="p-3 border-t border-gray-200">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Tell me what you need..."
            disabled={loading}
            className="flex-1 text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || loading}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  )
}

function AssistantMessage({ message }: { message: CopilotMessage }) {
  const response = message.response
  const sections = parseMarkdownSections(message.content)

  if (sections && sections.length > 0) {
    return (
      <div className="space-y-2">
        {response?.status === 'needs_clarification' && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-sm text-amber-800">
            {message.content}
          </div>
        )}
        {response?.status !== 'needs_clarification' && sections.map((section, i) => (
          <div
            key={i}
            className={`border rounded-lg px-3 py-2 text-sm ${sectionStyles[section.label] || 'bg-gray-50 border-gray-200'}`}
          >
            <div className="flex items-center gap-1.5 mb-1">
              <span className="text-xs">{sectionIcons[section.label] || '📝'}</span>
              <span className="text-xs font-semibold text-gray-600 uppercase">{section.label}</span>
            </div>
            <div className="text-gray-700 whitespace-pre-line text-xs leading-relaxed">
              {section.content}
            </div>
          </div>
        ))}
      </div>
    )
  }

  // Fallback: plain message
  return (
    <div className={`rounded-lg px-3 py-2 text-sm ${
      response?.status === 'needs_clarification'
        ? 'bg-amber-50 border border-amber-200 text-amber-800'
        : response?.status === 'infeasible'
        ? 'bg-red-50 border border-red-200 text-red-800'
        : 'bg-gray-100 text-gray-800'
    }`}>
      <div className="whitespace-pre-line text-xs leading-relaxed">{message.content}</div>
    </div>
  )
}
