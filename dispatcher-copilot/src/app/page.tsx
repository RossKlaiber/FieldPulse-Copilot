'use client'

import { ScheduleGrid } from '@/components/schedule-grid'
import { CopilotPanel } from '@/components/copilot-panel'
import { OptimizerToolbar } from '@/components/optimizer-toolbar'
import { PreviewBanner } from '@/components/preview-banner'
import { UnscheduledJobs } from '@/components/unscheduled-jobs'
import { useScheduleStore } from '@/store/schedule-store'

export default function Home() {
  const resetToSeed = useScheduleStore((s) => s.resetToSeed)

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <h1 className="text-lg font-bold text-gray-900">
            <span className="text-blue-600">FieldPulse</span> Dispatch Calendar
          </h1>
          <span className="text-sm text-gray-500">{today}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-gray-400 bg-gray-100 px-2 py-1 rounded">
            Prototype Demo
          </span>
          <button
            onClick={resetToSeed}
            className="text-xs text-gray-500 hover:text-gray-700 border border-gray-200 rounded px-2 py-1 hover:bg-gray-50"
          >
            Reset Data
          </button>
        </div>
      </header>

      {/* Main content */}
      <div className="flex-1 flex min-h-0">
        {/* Left: Schedule area */}
        <div className="flex-1 flex flex-col min-w-0 p-4 gap-3 overflow-y-auto">
          <OptimizerToolbar />
          <PreviewBanner />
          <UnscheduledJobs />
          <ScheduleGrid />
        </div>

        {/* Right: Copilot panel */}
        <div className="w-96 min-w-80 border-l border-gray-200 flex flex-col">
          <CopilotPanel />
        </div>
      </div>
    </div>
  )
}
