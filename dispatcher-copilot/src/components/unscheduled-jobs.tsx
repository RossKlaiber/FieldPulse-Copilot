'use client'

import { useScheduleStore } from '@/store/schedule-store'

const priorityColors: Record<string, string> = {
  urgent: 'bg-red-100 text-red-700 border-red-300',
  high: 'bg-orange-100 text-orange-700 border-orange-300',
  medium: 'bg-yellow-100 text-yellow-700 border-yellow-300',
  low: 'bg-gray-100 text-gray-600 border-gray-300',
}

export function UnscheduledJobs() {
  const unscheduledJobs = useScheduleStore((s) => s.unscheduledJobs)

  if (unscheduledJobs.length === 0) return null

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-3">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
          Unscheduled Jobs
        </h3>
        <span className="text-xs text-gray-400">{unscheduledJobs.length} pending</span>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {unscheduledJobs.map((job) => (
          <div
            key={job.id}
            className={`flex-shrink-0 border rounded-lg px-3 py-2 text-xs ${priorityColors[job.priority]}`}
          >
            <div className="font-medium">{job.customerName}</div>
            <div className="text-[10px] opacity-75">{job.serviceType}</div>
            <div className="text-[10px] opacity-60 mt-0.5">
              {job.priority.toUpperCase()} · {job.duration}h
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
