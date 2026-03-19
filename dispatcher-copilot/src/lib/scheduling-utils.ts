import { Technician, Job, ServiceType } from './types'

// Euclidean distance between two points (pseudo-coords)
export function distance(x1: number, y1: number, x2: number, y2: number): number {
  return Math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2)
}

// Convert pseudo-coord distance to approximate drive minutes (scale factor)
export function driveMinutes(x1: number, y1: number, x2: number, y2: number): number {
  const d = distance(x1, y1, x2, y2)
  return Math.round(d * 500) // ~500 min per degree ≈ realistic-ish for demo
}

// Check if tech has the required skill
export function hasSkill(tech: Technician, requiredSkill: ServiceType): boolean {
  return tech.skills.includes(requiredSkill)
}

// Check if a job fits within a tech's shift
export function fitsInShift(tech: Technician, startTime: number, endTime: number): boolean {
  return startTime >= tech.shiftStart && endTime <= tech.shiftEnd
}

// Find available time gaps for a technician given their current jobs
export function findGaps(tech: Technician, jobs: Job[]): { start: number; end: number }[] {
  const techJobs = jobs
    .filter(j => j.assignedTechId === tech.id)
    .sort((a, b) => a.startTime - b.startTime)

  const gaps: { start: number; end: number }[] = []
  let cursor = tech.shiftStart

  for (const job of techJobs) {
    if (job.startTime > cursor) {
      gaps.push({ start: cursor, end: job.startTime })
    }
    cursor = Math.max(cursor, job.endTime)
  }

  if (cursor < tech.shiftEnd) {
    gaps.push({ start: cursor, end: tech.shiftEnd })
  }

  return gaps
}

// Check if a duration fits in any gap, respecting arrival window
export function findBestSlot(
  gaps: { start: number; end: number }[],
  duration: number,
  windowStart?: number,
  windowEnd?: number
): { start: number; end: number } | null {
  for (const gap of gaps) {
    const effectiveStart = windowStart ? Math.max(gap.start, windowStart) : gap.start
    const effectiveEnd = windowEnd ? Math.min(gap.end, windowEnd) : gap.end

    if (effectiveEnd - effectiveStart >= duration) {
      return { start: effectiveStart, end: effectiveStart + duration }
    }
  }

  // Fallback: try without arrival window constraint
  for (const gap of gaps) {
    if (gap.end - gap.start >= duration) {
      return { start: gap.start, end: gap.start + duration }
    }
  }

  return null
}

// Calculate total scheduled hours for a technician
export function totalScheduledHours(techId: string, jobs: Job[]): number {
  return jobs
    .filter(j => j.assignedTechId === techId)
    .reduce((sum, j) => sum + j.duration, 0)
}

// Get the last job location for a tech (for drive time calculation)
export function lastJobLocation(techId: string, jobs: Job[], beforeTime: number): { x: number; y: number } | null {
  const techJobs = jobs
    .filter(j => j.assignedTechId === techId && j.endTime <= beforeTime)
    .sort((a, b) => b.endTime - a.endTime)

  return techJobs.length > 0 ? { x: techJobs[0].x, y: techJobs[0].y } : null
}
