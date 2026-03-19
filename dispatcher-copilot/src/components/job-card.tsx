'use client'

import { Job, formatTime } from '@/lib/types'
import { useScheduleStore } from '@/store/schedule-store'

const serviceColors: Record<string, string> = {
  'HVAC Install': 'bg-blue-500',
  'HVAC Repair': 'bg-blue-400',
  'Electrical': 'bg-amber-400',
  'Panel Upgrade': 'bg-amber-500',
  'Plumbing': 'bg-emerald-400',
  'Gas Line': 'bg-emerald-500',
  'Gas Line Inspect': 'bg-emerald-300',
}

const serviceColorsLight: Record<string, string> = {
  'HVAC Install': 'bg-blue-100 border-blue-400',
  'HVAC Repair': 'bg-blue-50 border-blue-300',
  'Electrical': 'bg-amber-100 border-amber-400',
  'Panel Upgrade': 'bg-amber-50 border-amber-400',
  'Plumbing': 'bg-emerald-100 border-emerald-400',
  'Gas Line': 'bg-emerald-50 border-emerald-400',
  'Gas Line Inspect': 'bg-emerald-50 border-emerald-300',
}

interface JobCardProps {
  job: Job
  isPreviewMove?: boolean
  isPreviewNew?: boolean
  isPreviewGhost?: boolean
  gridStartHour: number
  gridEndHour: number
}

export function JobCard({ job, isPreviewMove, isPreviewNew, isPreviewGhost, gridStartHour, gridEndHour }: JobCardProps) {
  const toggleJobLock = useScheduleStore((s) => s.toggleJobLock)
  const totalHours = gridEndHour - gridStartHour
  const leftPercent = ((job.startTime - gridStartHour) / totalHours) * 100
  const widthPercent = ((job.endTime - job.startTime) / totalHours) * 100

  let cardClass = `absolute top-1 bottom-1 rounded px-1.5 py-0.5 text-xs cursor-pointer overflow-hidden transition-all border `

  if (isPreviewGhost) {
    cardClass += `opacity-30 border-dashed border-gray-400 bg-gray-200 `
  } else if (isPreviewMove) {
    cardClass += `border-2 border-dashed border-purple-500 ${serviceColorsLight[job.serviceType] || 'bg-purple-50 border-purple-400'} animate-pulse-preview `
  } else if (isPreviewNew) {
    cardClass += `border-2 border-dashed border-green-500 bg-green-50 animate-pulse-preview `
  } else {
    cardClass += `${serviceColors[job.serviceType] || 'bg-gray-400'} text-white border-transparent `
  }

  if (job.locked && !isPreviewGhost) {
    cardClass += `ring-2 ring-orange-400 ring-offset-1 `
  }

  return (
    <div
      className={cardClass}
      style={{
        left: `${Math.max(0, leftPercent)}%`,
        width: `${Math.min(widthPercent, 100 - leftPercent)}%`,
        minWidth: '60px',
        zIndex: isPreviewMove || isPreviewNew ? 20 : 10,
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (!isPreviewGhost) toggleJobLock(job.id)
      }}
      title={`${job.customerName} — ${job.serviceType}\n${formatTime(job.startTime)}–${formatTime(job.endTime)}\n${job.notes || ''}\nClick to ${job.locked ? 'unlock' : 'lock'}`}
    >
      <div className="flex items-center gap-1 font-medium truncate">
        {job.locked && <span>🔒</span>}
        {isPreviewMove && <span className="text-purple-700 font-bold text-[10px] bg-purple-100 rounded px-0.5">MOVE</span>}
        {isPreviewNew && <span className="text-green-700 font-bold text-[10px] bg-green-100 rounded px-0.5">NEW</span>}
        <span className={isPreviewMove || isPreviewNew ? 'text-gray-800' : ''}>{job.customerName}</span>
      </div>
      <div className={`truncate ${isPreviewMove || isPreviewNew ? 'text-gray-600' : 'text-white/80'} text-[10px]`}>
        {job.serviceType}
      </div>
      {(isPreviewMove || isPreviewNew) && (
        <div className="text-[10px] text-gray-500">
          {formatTime(job.startTime)}–{formatTime(job.endTime)}
        </div>
      )}
    </div>
  )
}
