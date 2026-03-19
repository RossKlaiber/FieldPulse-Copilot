import {
  Technician, Job, OptimizationGoal,
  PreviewProposal, ProposedAssignment, Alternative,
} from './types'
import {
  hasSkill, findGaps, findBestSlot,
  driveMinutes, totalScheduledHours, lastJobLocation,
} from './scheduling-utils'

// ============================================================
// Optimization Preview Engine
// Greedy heuristic — good enough for a believable demo
// Matches the run_optimization_preview tool from the PDF
// ============================================================

interface OptimizationInput {
  jobIds: string[]
  technicianIds: string[] // ['all'] = all available techs
  lockedJobs?: string[]
  optimizationGoal?: OptimizationGoal
  allJobs: Job[]
  allTechs: Technician[]
  unscheduledJobs: Job[]
}

interface CandidateScore {
  techId: string
  techName: string
  slot: { start: number; end: number }
  driveMin: number
  score: number
  warning?: string
}

function generatePreviewId(): string {
  return 'prev_' + Math.random().toString(36).substring(2, 8)
}

export function runOptimizationPreview(input: OptimizationInput): PreviewProposal {
  const {
    jobIds,
    technicianIds,
    lockedJobs = [],
    optimizationGoal = 'minimize_drive_time',
    allJobs,
    allTechs,
    unscheduledJobs,
  } = input

  const previewId = generatePreviewId()
  const proposedAssignments: ProposedAssignment[] = []
  const alternatives: Alternative[] = []
  const movedJobs: string[] = []
  const warnings: string[] = []
  const infeasibleJobs: string[] = []
  const reasoningParts: string[] = []

  // Resolve target techs
  const candidateTechs = technicianIds.includes('all')
    ? allTechs.filter((t) => t.status !== 'sick')
    : allTechs.filter((t) => technicianIds.includes(t.id) && t.status !== 'sick')

  if (candidateTechs.length === 0) {
    warnings.push('No available technicians for assignment')
    return { previewId, proposedAssignments, movedJobs, warnings, infeasibleJobs: jobIds, alternatives, reasoning: 'No available techs.' }
  }

  // Build a working copy of jobs for gap tracking
  const workingJobs = [...allJobs]

  // Resolve target jobs (from scheduled or unscheduled)
  const targetJobs: Job[] = []
  for (const jid of jobIds) {
    if (lockedJobs.includes(jid)) continue
    const scheduled = allJobs.find((j) => j.id === jid)
    const unsched = unscheduledJobs.find((j) => j.id === jid)
    const job = scheduled || unsched
    if (job) {
      if (job.locked) {
        warnings.push(`${job.customerName} job (${job.id}) is locked — skipping`)
        continue
      }
      targetJobs.push(job)
    }
  }

  // Sort by priority (urgent > high > medium > low)
  const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3 }
  targetJobs.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority])

  // For each job, find best tech+slot
  for (const job of targetJobs) {
    const candidates: CandidateScore[] = []

    for (const tech of candidateTechs) {
      // Hard constraint: skill match
      if (!hasSkill(tech, job.requiredSkill)) continue

      // Hard constraint: not sick
      if (tech.status === 'sick') continue

      // Find available gaps (using working jobs that include already-assigned preview jobs)
      const gaps = findGaps(tech, workingJobs)
      const slot = findBestSlot(gaps, job.duration, job.arrivalWindowStart, job.arrivalWindowEnd)

      if (!slot) continue

      // Hard constraint: fits in shift
      if (slot.end > tech.shiftEnd) {
        // Still consider as alternative with overtime warning
        const overtimeMin = Math.round((slot.end - tech.shiftEnd) * 60)
        candidates.push({
          techId: tech.id,
          techName: tech.name,
          slot,
          driveMin: computeDriveMinutes(tech, job, workingJobs, slot.start),
          score: -1000, // penalty
          warning: `Extends ${overtimeMin} min past shift end`,
        })
        continue
      }

      // Compute scores
      const driveMins = computeDriveMinutes(tech, job, workingJobs, slot.start)
      let score = 0

      switch (optimizationGoal) {
        case 'minimize_drive_time':
          score = -driveMins // lower drive time = higher score
          break
        case 'maximize_jobs':
          score = 100 - driveMins * 0.5 // favor fitting the job, slight drive penalty
          break
        case 'balance_workload': {
          const currentHours = totalScheduledHours(tech.id, workingJobs)
          score = -(currentHours + job.duration) * 10 - driveMins * 0.3 // prefer less-loaded techs
          break
        }
      }

      // Bonus for same zone
      if (tech.zone === job.zone) score += 15

      // Bonus if already assigned to this tech (minimize disruption)
      if (job.assignedTechId === tech.id) score += 20

      candidates.push({
        techId: tech.id,
        techName: tech.name,
        slot,
        driveMin: driveMins,
        score,
      })
    }

    // Sort by score (highest first)
    candidates.sort((a, b) => b.score - a.score)

    if (candidates.length === 0) {
      infeasibleJobs.push(job.id)
      warnings.push(`No qualified technician available for ${job.customerName} (${job.serviceType})`)
      reasoningParts.push(`${job.id}: infeasible — no qualified tech with available slot`)
      continue
    }

    const best = candidates[0]
    const isMoved = job.assignedTechId !== null && job.assignedTechId !== best.techId
    const previousTech = isMoved ? allTechs.find((t) => t.id === job.assignedTechId) : null

    proposedAssignments.push({
      jobId: job.id,
      techId: best.techId,
      techName: best.techName,
      startTime: best.slot.start,
      endTime: best.slot.end,
      driveMinutes: best.driveMin,
      previousTechId: job.assignedTechId,
      previousTechName: previousTech?.name,
    })

    if (isMoved) movedJobs.push(job.id)
    if (best.warning) warnings.push(best.warning)

    // Add top alternative if different from best
    const altCandidate = candidates.find((c) => c.techId !== best.techId)
    if (altCandidate) {
      alternatives.push({
        jobId: job.id,
        techId: altCandidate.techId,
        techName: altCandidate.techName,
        startTime: altCandidate.slot.start,
        endTime: altCandidate.slot.end,
        driveMinutes: altCandidate.driveMin,
        warning: altCandidate.warning || `Alternative: ${altCandidate.driveMin} min drive`,
      })
    }

    reasoningParts.push(
      `${job.id} (${job.customerName}): → ${best.techName} at ${best.slot.start}–${best.slot.end}, ${best.driveMin} min drive${isMoved ? ` (moved from ${previousTech?.name})` : ''}`
    )

    // Update working jobs for subsequent gap calculation
    if (!workingJobs.find((j) => j.id === job.id)) {
      workingJobs.push({ ...job, assignedTechId: best.techId, startTime: best.slot.start, endTime: best.slot.end })
    } else {
      const idx = workingJobs.findIndex((j) => j.id === job.id)
      workingJobs[idx] = { ...workingJobs[idx], assignedTechId: best.techId, startTime: best.slot.start, endTime: best.slot.end }
    }
  }

  const reasoning = reasoningParts.join('\n')

  return {
    previewId,
    proposedAssignments,
    movedJobs,
    warnings,
    infeasibleJobs,
    alternatives,
    reasoning,
  }
}

function computeDriveMinutes(tech: Technician, job: Job, jobs: Job[], startTime: number): number {
  const lastLoc = lastJobLocation(tech.id, jobs, startTime)
  if (lastLoc) {
    return driveMinutes(lastLoc.x, lastLoc.y, job.x, job.y)
  }
  // From tech's home base
  return driveMinutes(tech.x, tech.y, job.x, job.y)
}

// ============================================================
// getScheduleState — matches the PDF's tool definition
// ============================================================

export interface ScheduleStateResult {
  technicians: {
    id: string
    name: string
    skills: string[]
    zone: string
    status: string
    jobs: {
      id: string
      type: string
      time: string
      customerId: string
      customerName: string
      locked: boolean
    }[]
    availableGaps: string[]
  }[]
  unscheduled: {
    id: string
    customer: string
    customerId: string
    type: string
    priority: string
    arrivalWindow: string
    durationHrs: number
    skillsRequired: string[]
  }[]
}

export function getScheduleState(
  techs: Technician[],
  jobs: Job[],
  unscheduled: Job[],
  techIds: string[] = ['all']
): ScheduleStateResult {
  const filteredTechs = techIds.includes('all')
    ? techs
    : techs.filter((t) => techIds.includes(t.id))

  return {
    technicians: filteredTechs.map((tech) => {
      const techJobs = jobs
        .filter((j) => j.assignedTechId === tech.id)
        .sort((a, b) => a.startTime - b.startTime)
      const gaps = findGaps(tech, jobs)

      return {
        id: tech.id,
        name: tech.name,
        skills: tech.skills,
        zone: tech.zone,
        status: tech.status,
        jobs: techJobs.map((j) => ({
          id: j.id,
          type: j.serviceType,
          time: `${formatHour(j.startTime)}-${formatHour(j.endTime)}`,
          customerId: j.customerId,
          customerName: j.customerName,
          locked: j.locked,
        })),
        availableGaps: gaps.map((g) => `${formatHour(g.start)}-${formatHour(g.end)}`),
      }
    }),
    unscheduled: unscheduled.map((j) => ({
      id: j.id,
      customer: j.customerName,
      customerId: j.customerId,
      type: j.serviceType,
      priority: j.priority,
      arrivalWindow: `${formatHour(j.arrivalWindowStart || 8)}-${formatHour(j.arrivalWindowEnd || 17)}`,
      durationHrs: j.duration,
      skillsRequired: [j.requiredSkill],
    })),
  }
}

function formatHour(h: number): string {
  const hours = Math.floor(h)
  const mins = Math.round((h - hours) * 60)
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`
}
