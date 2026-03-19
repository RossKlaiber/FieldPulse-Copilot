import { create } from 'zustand'
import { Technician, Job, PreviewProposal, CopilotMessage } from '@/lib/types'
import { technicians as seedTechs, scheduledJobs as seedScheduled, unscheduledJobs as seedUnscheduled } from '@/lib/mock-data'

interface ScheduleState {
  // Core data
  technicians: Technician[]
  committedJobs: Job[]
  unscheduledJobs: Job[]

  // Preview state (null = no active preview)
  previewProposal: PreviewProposal | null

  // Copilot chat
  copilotMessages: CopilotMessage[]
  copilotLoading: boolean

  // Actions
  markTechSick: (techId: string) => void
  markTechAvailable: (techId: string) => void
  toggleJobLock: (jobId: string) => void
  setPreview: (proposal: PreviewProposal) => void
  applyPreview: () => void
  discardPreview: () => void
  addCopilotMessage: (msg: CopilotMessage) => void
  setCopilotLoading: (loading: boolean) => void
  resetToSeed: () => void
}

export const useScheduleStore = create<ScheduleState>((set, get) => ({
  technicians: structuredClone(seedTechs),
  committedJobs: structuredClone(seedScheduled),
  unscheduledJobs: structuredClone(seedUnscheduled),
  previewProposal: null,
  copilotMessages: [],
  copilotLoading: false,

  markTechSick: (techId) =>
    set((state) => ({
      technicians: state.technicians.map((t) =>
        t.id === techId ? { ...t, status: 'sick' as const } : t
      ),
    })),

  markTechAvailable: (techId) =>
    set((state) => ({
      technicians: state.technicians.map((t) =>
        t.id === techId ? { ...t, status: 'available' as const } : t
      ),
    })),

  toggleJobLock: (jobId) =>
    set((state) => ({
      committedJobs: state.committedJobs.map((j) =>
        j.id === jobId ? { ...j, locked: !j.locked } : j
      ),
    })),

  setPreview: (proposal) => set({ previewProposal: proposal }),

  applyPreview: () =>
    set((state) => {
      const proposal = state.previewProposal
      if (!proposal) return state

      let updatedJobs = [...state.committedJobs]
      let updatedUnscheduled = [...state.unscheduledJobs]

      for (const assignment of proposal.proposedAssignments) {
        // Check if this is a currently unscheduled job being assigned
        const unscheduledIdx = updatedUnscheduled.findIndex((j) => j.id === assignment.jobId)
        if (unscheduledIdx >= 0) {
          const job = updatedUnscheduled[unscheduledIdx]
          updatedUnscheduled = updatedUnscheduled.filter((_, i) => i !== unscheduledIdx)
          updatedJobs.push({
            ...job,
            assignedTechId: assignment.techId,
            startTime: assignment.startTime,
            endTime: assignment.endTime,
          })
        } else {
          // Existing scheduled job being reassigned
          updatedJobs = updatedJobs.map((j) =>
            j.id === assignment.jobId
              ? {
                  ...j,
                  assignedTechId: assignment.techId,
                  startTime: assignment.startTime,
                  endTime: assignment.endTime,
                }
              : j
          )
        }
      }

      return {
        committedJobs: updatedJobs,
        unscheduledJobs: updatedUnscheduled,
        previewProposal: null,
      }
    }),

  discardPreview: () => set({ previewProposal: null }),

  addCopilotMessage: (msg) =>
    set((state) => ({
      copilotMessages: [...state.copilotMessages, msg],
    })),

  setCopilotLoading: (loading) => set({ copilotLoading: loading }),

  resetToSeed: () =>
    set({
      technicians: structuredClone(seedTechs),
      committedJobs: structuredClone(seedScheduled),
      unscheduledJobs: structuredClone(seedUnscheduled),
      previewProposal: null,
      copilotMessages: [],
      copilotLoading: false,
    }),
}))
