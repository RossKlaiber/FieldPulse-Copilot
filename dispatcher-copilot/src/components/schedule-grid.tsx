'use client'

import { useScheduleStore } from '@/store/schedule-store'
import { JobCard } from './job-card'
import { Job } from '@/lib/types'

const GRID_START = 8 // 8 AM
const GRID_END = 18   // 6 PM
const HOURS = Array.from({ length: GRID_END - GRID_START }, (_, i) => GRID_START + i)

const skillBadgeColors: Record<string, string> = {
  'HVAC': 'bg-blue-100 text-blue-700',
  'Electrical': 'bg-amber-100 text-amber-700',
  'Plumbing': 'bg-emerald-100 text-emerald-700',
  'Gas': 'bg-emerald-100 text-emerald-700',
  'Panel': 'bg-amber-100 text-amber-700',
}

function getSkillBadgeColor(skill: string): string {
  for (const [key, color] of Object.entries(skillBadgeColors)) {
    if (skill.includes(key)) return color
  }
  return 'bg-gray-100 text-gray-600'
}

function formatHourLabel(h: number): string {
  if (h === 0 || h === 12) return '12' + (h === 0 ? 'AM' : 'PM')
  return (h > 12 ? h - 12 : h) + (h >= 12 ? 'PM' : 'AM')
}

export function ScheduleGrid() {
  const technicians = useScheduleStore((s) => s.technicians)
  const committedJobs = useScheduleStore((s) => s.committedJobs)
  const preview = useScheduleStore((s) => s.previewProposal)

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
      {/* Time header */}
      <div className="flex border-b border-gray-200">
        <div className="w-48 min-w-48 bg-gray-50 border-r border-gray-200 px-3 py-2 text-xs font-semibold text-gray-500 uppercase">
          Technician
        </div>
        <div className="flex-1 flex">
          {HOURS.map((h) => (
            <div
              key={h}
              className="flex-1 text-center text-xs text-gray-400 py-2 border-r border-gray-100 last:border-r-0"
            >
              {formatHourLabel(h)}
            </div>
          ))}
        </div>
      </div>

      {/* Tech rows */}
      {technicians.map((tech) => {
        const isSick = tech.status === 'sick'
        const techJobs = committedJobs.filter((j) => j.assignedTechId === tech.id)

        // Preview: jobs being moved TO this tech
        const previewJobsHere: Job[] = []
        // Preview: jobs being moved FROM this tech (ghost)
        const ghostJobIds: string[] = []

        if (preview) {
          for (const assignment of preview.proposedAssignments) {
            if (assignment.techId === tech.id) {
              // This tech is receiving a job
              const existingJob = committedJobs.find((j) => j.id === assignment.jobId)
              const unschedJob = useScheduleStore.getState().unscheduledJobs.find((j) => j.id === assignment.jobId)
              const sourceJob = existingJob || unschedJob
              if (sourceJob) {
                previewJobsHere.push({
                  ...sourceJob,
                  assignedTechId: tech.id,
                  startTime: assignment.startTime,
                  endTime: assignment.endTime,
                })
              }
            }
            // If this tech is losing a job
            if (assignment.previousTechId === tech.id && assignment.techId !== tech.id) {
              ghostJobIds.push(assignment.jobId)
            }
          }
        }

        return (
          <div
            key={tech.id}
            className={`flex border-b border-gray-100 last:border-b-0 ${
              isSick ? 'bg-red-50' : 'hover:bg-gray-50/50'
            }`}
          >
            {/* Tech info */}
            <div className={`w-48 min-w-48 border-r border-gray-200 px-3 py-2 ${isSick ? 'bg-red-100/60' : 'bg-gray-50/50'}`}>
              <div className="flex items-center gap-2">
                <span className={`inline-block w-2 h-2 rounded-full ${
                  isSick ? 'bg-red-500' : 'bg-green-500'
                }`} />
                <span className={`font-medium text-sm ${isSick ? 'text-red-700 line-through' : 'text-gray-800'}`}>
                  {tech.name}
                </span>
              </div>
              {isSick && (
                <span className="text-[10px] font-semibold text-red-600 bg-red-200 rounded px-1 mt-0.5 inline-block">
                  OUT SICK
                </span>
              )}
              <div className="flex flex-wrap gap-0.5 mt-1">
                {tech.skills.slice(0, 3).map((skill) => (
                  <span
                    key={skill}
                    className={`text-[9px] px-1 rounded ${getSkillBadgeColor(skill)}`}
                  >
                    {skill.replace(' Inspect', '').replace(' Upgrade', '')}
                  </span>
                ))}
              </div>
              <div className="text-[10px] text-gray-400 mt-0.5">{tech.zone}</div>
            </div>

            {/* Timeline */}
            <div className="flex-1 relative" style={{ minHeight: '64px' }}>
              {/* Hour grid lines */}
              <div className="absolute inset-0 flex">
                {HOURS.map((h) => (
                  <div key={h} className="flex-1 border-r border-gray-100 last:border-r-0" />
                ))}
              </div>

              {/* Sick overlay */}
              {isSick && (
                <div className="absolute inset-0 bg-red-100/40 flex items-center justify-center">
                  <span className="text-red-400 text-xs font-medium">Out Sick — Jobs need coverage</span>
                </div>
              )}

              {/* Committed jobs */}
              {techJobs.map((job) => {
                const isGhost = ghostJobIds.includes(job.id)
                return (
                  <JobCard
                    key={job.id}
                    job={job}
                    isPreviewGhost={isGhost}
                    gridStartHour={GRID_START}
                    gridEndHour={GRID_END}
                  />
                )
              })}

              {/* Preview jobs incoming */}
              {previewJobsHere.map((job) => {
                const isExistingOnThisTech = techJobs.some((j) => j.id === job.id)
                // Don't double-render if job is staying on same tech
                if (isExistingOnThisTech) return null
                const isNew = !committedJobs.find((j) => j.id === job.id)
                return (
                  <JobCard
                    key={`preview-${job.id}`}
                    job={job}
                    isPreviewMove={!isNew}
                    isPreviewNew={isNew}
                    gridStartHour={GRID_START}
                    gridEndHour={GRID_END}
                  />
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
