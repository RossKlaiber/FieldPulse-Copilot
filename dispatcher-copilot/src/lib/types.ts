// ============================================================
// Core Data Types — aligned with FieldPulse AI PM Assignment
// ============================================================

export type ServiceType = 'HVAC Install' | 'HVAC Repair' | 'Electrical' | 'Panel Upgrade' | 'Plumbing' | 'Gas Line' | 'Gas Line Inspect'

export type TechStatus = 'available' | 'busy' | 'sick'

export type JobPriority = 'low' | 'medium' | 'high' | 'urgent'

export type OptimizationGoal = 'minimize_drive_time' | 'maximize_jobs' | 'balance_workload'

export type CopilotStatus = 'ready_for_preview' | 'needs_clarification' | 'infeasible'

export type CopilotIntent = 'schedule' | 'reschedule' | 'rebalance' | 'sick_day' | 'query' | 'clarification_needed'

export interface Technician {
  id: string
  name: string
  skills: ServiceType[]
  zone: string
  shiftStart: number // hour in 24h format, e.g. 8
  shiftEnd: number   // hour in 24h format, e.g. 17
  status: TechStatus
  x: number // pseudo-location
  y: number
}

export interface Job {
  id: string
  customerName: string
  customerId: string
  serviceType: ServiceType
  requiredSkill: ServiceType
  zone: string
  x: number
  y: number
  startTime: number  // hour, e.g. 9.0 = 9:00 AM, 9.5 = 9:30 AM
  endTime: number
  duration: number   // hours
  priority: JobPriority
  locked: boolean
  assignedTechId: string | null
  arrivalWindowStart?: number
  arrivalWindowEnd?: number
  notes?: string
}

export interface ProposedAssignment {
  jobId: string
  techId: string
  techName: string
  startTime: number
  endTime: number
  driveMinutes: number
  previousTechId?: string | null
  previousTechName?: string
}

export interface Alternative {
  jobId: string
  techId: string
  techName: string
  startTime: number
  endTime: number
  driveMinutes: number
  warning: string
}

export interface PreviewProposal {
  previewId: string
  proposedAssignments: ProposedAssignment[]
  movedJobs: string[] // job IDs that changed tech
  warnings: string[]
  infeasibleJobs: string[]
  alternatives: Alternative[]
  reasoning: string
}

export interface OptimizationParameters {
  intent: CopilotIntent
  previewId: string | null
  targetJobs: string[]
  targetTechs: string[]
  lockedJobs: string[]
  hardConstraintsApplied: string[]
  softPreferencesApplied: string[]
  affectedCustomers: string[]
}

export interface CopilotResponse {
  _reasoning: string
  status: CopilotStatus
  optimizationParameters: OptimizationParameters | null
  dispatcherMessage: string
  preview?: PreviewProposal | null
}

export interface CopilotMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  response?: CopilotResponse
}

// Helper to format time like "2:30 PM"
export function formatTime(hour: number): string {
  const h = Math.floor(hour)
  const m = Math.round((hour - h) * 60)
  const period = h >= 12 ? 'PM' : 'AM'
  const displayH = h > 12 ? h - 12 : h === 0 ? 12 : h
  return m === 0 ? `${displayH}:00 ${period}` : `${displayH}:${m.toString().padStart(2, '0')} ${period}`
}

export function formatTimeRange(start: number, end: number): string {
  return `${formatTime(start)}–${formatTime(end)}`
}
