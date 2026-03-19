'use client'

import { useState } from 'react'
import { useScheduleStore } from '@/store/schedule-store'
import { runOptimizationPreview } from '@/lib/optimizer'
import { OptimizationGoal } from '@/lib/types'

export function OptimizerToolbar() {
  const [goal, setGoal] = useState<OptimizationGoal>('minimize_drive_time')
  const [selectedTechId, setSelectedTechId] = useState('')
  const technicians = useScheduleStore((s) => s.technicians)
  const committedJobs = useScheduleStore((s) => s.committedJobs)
  const unscheduledJobs = useScheduleStore((s) => s.unscheduledJobs)
  const preview = useScheduleStore((s) => s.previewProposal)
  const setPreview = useScheduleStore((s) => s.setPreview)
  const discardPreview = useScheduleStore((s) => s.discardPreview)
  const markTechSick = useScheduleStore((s) => s.markTechSick)
  const markTechAvailable = useScheduleStore((s) => s.markTechAvailable)

  const handleRunPreview = () => {
    // Optimize all unscheduled jobs by default
    const jobIds = unscheduledJobs.map((j) => j.id)
    if (jobIds.length === 0) return

    const result = runOptimizationPreview({
      jobIds,
      technicianIds: ['all'],
      lockedJobs: committedJobs.filter((j) => j.locked).map((j) => j.id),
      optimizationGoal: goal,
      allJobs: committedJobs,
      allTechs: technicians,
      unscheduledJobs,
    })

    setPreview(result)
  }

  const handleToggleSick = () => {
    if (!selectedTechId) return
    const tech = technicians.find((t) => t.id === selectedTechId)
    if (!tech) return

    if (tech.status === 'sick') {
      markTechAvailable(selectedTechId)
    } else {
      markTechSick(selectedTechId)
    }
  }

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-3 flex items-center gap-3 flex-wrap">
      <div className="flex items-center gap-2">
        <label className="text-xs font-medium text-gray-500 uppercase">Goal</label>
        <select
          value={goal}
          onChange={(e) => setGoal(e.target.value as OptimizationGoal)}
          className="text-sm border border-gray-300 rounded px-2 py-1.5 bg-white"
        >
          <option value="minimize_drive_time">Minimize Drive Time</option>
          <option value="maximize_jobs">Maximize Jobs</option>
          <option value="balance_workload">Balance Workload</option>
        </select>
      </div>

      <div className="w-px h-6 bg-gray-200" />

      <div className="flex items-center gap-2">
        <select
          value={selectedTechId}
          onChange={(e) => setSelectedTechId(e.target.value)}
          className="text-sm border border-gray-300 rounded px-2 py-1.5 bg-white"
        >
          <option value="">Select Technician</option>
          {technicians.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} {t.status === 'sick' ? '(sick)' : ''}
            </option>
          ))}
        </select>
        <button
          onClick={handleToggleSick}
          disabled={!selectedTechId}
          className="text-sm px-3 py-1.5 rounded bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {selectedTechId && technicians.find((t) => t.id === selectedTechId)?.status === 'sick'
            ? 'Mark Available'
            : 'Mark Sick'}
        </button>
      </div>

      <div className="w-px h-6 bg-gray-200" />

      <button
        onClick={handleRunPreview}
        disabled={unscheduledJobs.length === 0 || !!preview}
        className="text-sm px-4 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        Run Optimization Preview
        {unscheduledJobs.length > 0 && (
          <span className="ml-1.5 bg-blue-500 text-white text-xs px-1.5 py-0.5 rounded-full">
            {unscheduledJobs.length}
          </span>
        )}
      </button>

      {preview && (
        <button
          onClick={discardPreview}
          className="text-sm px-3 py-1.5 rounded bg-gray-100 text-gray-600 border border-gray-200 hover:bg-gray-200"
        >
          Reset Preview
        </button>
      )}
    </div>
  )
}
