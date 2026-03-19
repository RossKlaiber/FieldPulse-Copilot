'use client'

import { useScheduleStore } from '@/store/schedule-store'

export function PreviewBanner() {
  const preview = useScheduleStore((s) => s.previewProposal)
  const applyPreview = useScheduleStore((s) => s.applyPreview)
  const discardPreview = useScheduleStore((s) => s.discardPreview)

  if (!preview) return null

  return (
    <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="w-3 h-3 rounded-full bg-purple-500 animate-pulse" />
        <div>
          <span className="font-semibold text-purple-800 text-sm">Preview Mode</span>
          <span className="text-purple-600 text-sm ml-2">
            {preview.proposedAssignments.length} assignment{preview.proposedAssignments.length !== 1 ? 's' : ''}
            {preview.movedJobs.length > 0 && ` (${preview.movedJobs.length} moved)`}
            {preview.infeasibleJobs.length > 0 && (
              <span className="text-red-600 ml-1">
                — {preview.infeasibleJobs.length} could not be placed
              </span>
            )}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {preview.warnings.length > 0 && (
          <span className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded px-2 py-1">
            {preview.warnings.length} warning{preview.warnings.length !== 1 ? 's' : ''}
          </span>
        )}
        <button
          onClick={applyPreview}
          className="text-sm px-3 py-1.5 rounded bg-green-600 text-white font-medium hover:bg-green-700"
        >
          Accept All
        </button>
        <button
          onClick={discardPreview}
          className="text-sm px-3 py-1.5 rounded bg-red-50 text-red-600 border border-red-200 hover:bg-red-100"
        >
          Reject All
        </button>
      </div>
    </div>
  )
}
