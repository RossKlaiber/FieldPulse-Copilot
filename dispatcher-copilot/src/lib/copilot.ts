import {
  Technician, Job, CopilotIntent, CopilotResponse,
  OptimizationGoal, formatTime, formatTimeRange,
} from './types'
import { runOptimizationPreview, getScheduleState } from './optimizer'

// ============================================================
// Copilot Engine — Fallback (deterministic) mode
// Implements the task decomposition from the PDF:
//   1. CLASSIFY INTENT
//   2. GATHER CONTEXT
//   3. EVALUATE CONSTRAINTS
//   4. RUN OPTIMIZER
//   5. DRAFT RESPONSE
// ============================================================

interface ParsedMessage {
  intent: CopilotIntent
  techNames: string[]
  customerNames: string[]
  serviceTypes: string[]
  lockRequests: string[] // customer names to lock
  timeHints: string[]
  isAmbiguous: boolean
  ambiguityReason?: string
  rawMessage: string
}

// Step 1: CLASSIFY INTENT + extract entities
export function parseDispatcherMessage(
  message: string,
  techs: Technician[],
  jobs: Job[],
  unscheduledJobs: Job[]
): ParsedMessage {
  const lower = message.toLowerCase()

  // Extract technician names mentioned
  const techNames = techs
    .filter((t) => lower.includes(t.name.toLowerCase()) || lower.includes(t.name.split(' ')[0].toLowerCase()))
    .map((t) => t.name)

  // Extract customer names mentioned
  const allJobs = [...jobs, ...unscheduledJobs]
  const customerNames = [...new Set(
    allJobs
      .filter((j) => lower.includes(j.customerName.toLowerCase()))
      .map((j) => j.customerName)
  )]

  // Extract service types
  const serviceTypes: string[] = []
  if (lower.includes('hvac')) serviceTypes.push('HVAC')
  if (lower.includes('electrical') || lower.includes('panel')) serviceTypes.push('Electrical')
  if (lower.includes('plumbing')) serviceTypes.push('Plumbing')
  if (lower.includes('gas line')) serviceTypes.push('Gas Line')

  // Extract lock requests ("keep the X install", "lock X", "don't move X")
  const lockRequests: string[] = []
  const keepMatch = lower.match(/keep\s+(?:the\s+)?(\w+)\s+(?:install|job|repair|appointment)/i)
  if (keepMatch) lockRequests.push(keepMatch[1])
  const lockMatch = lower.match(/lock\s+(?:the\s+)?(\w+)/i)
  if (lockMatch) lockRequests.push(lockMatch[1])
  const dontMoveMatch = lower.match(/(?:don'?t|do not)\s+move\s+(?:the\s+)?(\w+)/i)
  if (dontMoveMatch) dontMoveMatch.slice(1).forEach(m => lockRequests.push(m))

  // Time hints
  const timeHints: string[] = []
  if (lower.includes('morning')) timeHints.push('morning')
  if (lower.includes('afternoon')) timeHints.push('afternoon')
  if (lower.includes('tomorrow')) timeHints.push('tomorrow')
  if (lower.includes('today')) timeHints.push('today')
  if (lower.match(/later/)) timeHints.push('later')

  // Classify intent
  let intent: CopilotIntent = 'query'

  if (lower.includes('sick') || lower.includes('called in') || lower.includes('out today') || lower.includes('off today')) {
    intent = 'sick_day'
  } else if (lower.includes('rebalance') || lower.includes('overloaded') || lower.includes('even out') || lower.includes('redistribute')) {
    intent = 'rebalance'
  } else if (lower.includes('fit in') || lower.includes('schedule') || lower.includes('new job') || lower.includes('slot for') || lower.includes('add')) {
    intent = 'schedule'
  } else if (lower.includes('move') || lower.includes('reschedule') || lower.includes('reassign') || lower.includes('swap') || lower.includes('change')) {
    intent = 'reschedule'
  }

  // Ambiguity detection
  let isAmbiguous = false
  let ambiguityReason: string | undefined

  // Check for ambiguous customer references
  if (customerNames.length > 0) {
    for (const name of customerNames) {
      const matchingJobs = allJobs.filter((j) => j.customerName === name)
      if (matchingJobs.length > 1 && intent === 'reschedule') {
        isAmbiguous = true
        const jobDescriptions = matchingJobs.map((j) =>
          `${j.customerName} — ${j.serviceType}${j.assignedTechId ? ` (assigned to ${techs.find(t => t.id === j.assignedTechId)?.name || 'unassigned'})` : ' (unscheduled)'}`
        )
        ambiguityReason = `I found ${matchingJobs.length} jobs for "${name}":\n${jobDescriptions.map((d, i) => `${i + 1}. ${d}`).join('\n')}\nWhich one did you mean?`
      }
    }
  }

  // If intent is reschedule but no customer or tech specified
  if (intent === 'reschedule' && customerNames.length === 0 && techNames.length === 0) {
    isAmbiguous = true
    ambiguityReason = 'Which job would you like me to reschedule? I need a customer name or job reference.'
  }

  return {
    intent: isAmbiguous ? 'clarification_needed' : intent,
    techNames,
    customerNames,
    serviceTypes,
    lockRequests,
    timeHints,
    isAmbiguous,
    ambiguityReason,
    rawMessage: message,
  }
}

// Step 2–5: Full copilot processing
export function processCopilotMessage(
  message: string,
  techs: Technician[],
  committedJobs: Job[],
  unscheduledJobs: Job[]
): CopilotResponse {
  const parsed = parseDispatcherMessage(message, techs, committedJobs, unscheduledJobs)

  // Handle clarification
  if (parsed.isAmbiguous) {
    return {
      _reasoning: `Intent: ${parsed.intent}. Ambiguity detected: ${parsed.ambiguityReason}`,
      status: 'needs_clarification',
      optimizationParameters: null,
      dispatcherMessage: parsed.ambiguityReason || 'Could you clarify what you need?',
    }
  }

  switch (parsed.intent) {
    case 'sick_day':
      return handleSickDay(parsed, techs, committedJobs, unscheduledJobs)
    case 'schedule':
      return handleSchedule(parsed, techs, committedJobs, unscheduledJobs)
    case 'rebalance':
      return handleRebalance(parsed, techs, committedJobs, unscheduledJobs)
    case 'reschedule':
      return handleReschedule(parsed, techs, committedJobs, unscheduledJobs)
    case 'query':
      return handleQuery(parsed, techs, committedJobs, unscheduledJobs)
    default:
      return {
        _reasoning: 'Could not classify intent',
        status: 'needs_clarification',
        optimizationParameters: null,
        dispatcherMessage: "I'm not sure what you need. Could you rephrase? For example: \"Jake called in sick\" or \"Fit in a new HVAC repair for Davis.\"",
      }
  }
}

// ============================================================
// Intent Handlers
// ============================================================

function handleSickDay(
  parsed: ParsedMessage,
  techs: Technician[],
  jobs: Job[],
  unscheduledJobs: Job[]
): CopilotResponse {
  const sickTech = techs.find((t) =>
    parsed.techNames.some((name) =>
      t.name.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(t.name.split(' ')[0].toLowerCase())
    )
  )

  if (!sickTech) {
    return {
      _reasoning: 'Sick day intent but no technician name matched',
      status: 'needs_clarification',
      optimizationParameters: null,
      dispatcherMessage: 'Which technician called in sick? Give me a name and I\'ll figure out coverage.',
    }
  }

  // Find jobs assigned to sick tech
  const sickTechJobs = jobs.filter((j) => j.assignedTechId === sickTech.id)

  if (sickTechJobs.length === 0) {
    return {
      _reasoning: `${sickTech.name} has no jobs today`,
      status: 'ready_for_preview',
      optimizationParameters: null,
      dispatcherMessage: `**UNDERSTANDING:** ${sickTech.name} called in sick.\n\n**ANALYSIS:** ${sickTech.name} has no jobs scheduled today, so no redistribution is needed.\n\n**RECOMMENDATION:** Just mark ${sickTech.name.split(' ')[0]} as out sick — the schedule is unaffected.`,
    }
  }

  // Determine locked jobs from message
  const lockedJobIds: string[] = []
  for (const lockReq of parsed.lockRequests) {
    const matchedJob = sickTechJobs.find((j) =>
      j.customerName.toLowerCase() === lockReq.toLowerCase()
    )
    if (matchedJob) lockedJobIds.push(matchedJob.id)
  }

  // Also respect already-locked jobs
  sickTechJobs.filter((j) => j.locked).forEach((j) => {
    if (!lockedJobIds.includes(j.id)) lockedJobIds.push(j.id)
  })

  // Jobs to redistribute
  const jobsToMove = sickTechJobs.filter((j) => !lockedJobIds.includes(j.id))
  const availableTechs = techs.filter((t) => t.id !== sickTech.id && t.status !== 'sick')

  const preview = runOptimizationPreview({
    jobIds: jobsToMove.map((j) => j.id),
    technicianIds: availableTechs.map((t) => t.id),
    lockedJobs: lockedJobIds,
    optimizationGoal: 'balance_workload',
    allJobs: jobs,
    allTechs: techs,
    unscheduledJobs,
  })

  const lockedNames = lockedJobIds.map((id) => {
    const j = jobs.find((job) => job.id === id)
    return j ? `${j.customerName} ${j.serviceType}` : id
  })

  const moveDetails = preview.proposedAssignments.map((a) => {
    const job = jobs.find((j) => j.id === a.jobId)
    return `- ${job?.customerName || a.jobId} (${job?.serviceType}) → ${a.techName}, ${formatTimeRange(a.startTime, a.endTime)}`
  }).join('\n')

  const infeasibleDetails = preview.infeasibleJobs.map((id) => {
    const job = jobs.find((j) => j.id === id)
    return `- ${job?.customerName || id} (${job?.serviceType}) — no qualified tech available`
  }).join('\n')

  let message = `**UNDERSTANDING:** ${sickTech.name.split(' ')[0]} called in sick. ${jobsToMove.length} job${jobsToMove.length > 1 ? 's need' : ' needs'} coverage${lockedNames.length > 0 ? `, keeping the ${lockedNames.join(', ')} locked` : ''}.\n\n`

  message += `**ANALYSIS:** I checked the ${availableTechs.length} available techs for skill matches, gaps, and drive time. `
  if (preview.proposedAssignments.length === jobsToMove.length) {
    message += `All ${jobsToMove.length} jobs can be covered.\n\n`
  } else {
    message += `${preview.proposedAssignments.length} of ${jobsToMove.length} jobs can be covered. ${preview.infeasibleJobs.length} couldn't be placed.\n\n`
  }

  message += `**RECOMMENDATION:** ${preview.proposedAssignments.length > 0 ? 'Accept the reassignments below.' : 'Manual intervention needed for infeasible jobs.'}\n\n`

  message += `**ACTION** (pending confirmation):\n`
  if (moveDetails) message += moveDetails + '\n'
  if (infeasibleDetails) message += `\nCould not place:\n${infeasibleDetails}\n`
  if (lockedNames.length > 0) message += `\nLocked (not moved): ${lockedNames.join(', ')}`

  return {
    _reasoning: `Intent: sick_day. Tech: ${sickTech.name}. ${jobsToMove.length} jobs to redistribute, ${lockedJobIds.length} locked. ${preview.reasoning}`,
    status: preview.proposedAssignments.length > 0 ? 'ready_for_preview' : 'infeasible',
    optimizationParameters: {
      intent: 'sick_day',
      previewId: preview.previewId,
      targetJobs: jobsToMove.map((j) => j.id),
      targetTechs: availableTechs.map((t) => t.id),
      lockedJobs: lockedJobIds,
      hardConstraintsApplied: ['skill_match', 'shift_hours', 'sick_tech_excluded'],
      softPreferencesApplied: ['balance_workload', 'minimize_drive_time'],
      affectedCustomers: jobsToMove.map((j) => j.customerId),
    },
    dispatcherMessage: message,
    preview,
  }
}

function handleSchedule(
  parsed: ParsedMessage,
  techs: Technician[],
  jobs: Job[],
  unscheduledJobs: Job[]
): CopilotResponse {
  // Find unscheduled job matching request
  let targetJob: Job | undefined

  if (parsed.customerNames.length > 0) {
    targetJob = unscheduledJobs.find((j) =>
      parsed.customerNames.some((name) => j.customerName.toLowerCase() === name.toLowerCase())
    )
  }

  if (!targetJob && parsed.serviceTypes.length > 0) {
    targetJob = unscheduledJobs.find((j) =>
      parsed.serviceTypes.some((st) => j.serviceType.toLowerCase().includes(st.toLowerCase()))
    )
  }

  if (!targetJob) {
    // Check if there's a high-priority unscheduled job that could match
    targetJob = unscheduledJobs.find((j) => j.priority === 'high' || j.priority === 'urgent')
  }

  if (!targetJob) {
    return {
      _reasoning: 'Schedule intent but no matching unscheduled job found',
      status: 'needs_clarification',
      optimizationParameters: null,
      dispatcherMessage: `I don't see a matching unscheduled job. Current unscheduled jobs:\n${unscheduledJobs.map((j) => `- ${j.customerName}: ${j.serviceType} (${j.priority})`).join('\n')}\n\nWhich one should I schedule?`,
    }
  }

  const availableTechs = techs.filter((t) => t.status !== 'sick')
  const goal: OptimizationGoal = 'minimize_drive_time'

  const preview = runOptimizationPreview({
    jobIds: [targetJob.id],
    technicianIds: availableTechs.map((t) => t.id),
    optimizationGoal: goal,
    allJobs: jobs,
    allTechs: techs,
    unscheduledJobs,
  })

  if (preview.proposedAssignments.length === 0) {
    return {
      _reasoning: `No tech available for ${targetJob.customerName} ${targetJob.serviceType}`,
      status: 'infeasible',
      optimizationParameters: null,
      dispatcherMessage: `**UNDERSTANDING:** Schedule the ${targetJob.customerName} ${targetJob.serviceType}.\n\n**ANALYSIS:** I couldn't find an available technician with the right skills and an open slot. ${preview.warnings.join('. ')}\n\n**RECOMMENDATION:** Consider expanding the time window or checking if any tech can go into overtime.`,
    }
  }

  const best = preview.proposedAssignments[0]
  const alt = preview.alternatives.length > 0 ? preview.alternatives[0] : null

  let message = `**UNDERSTANDING:** Scheduling the ${targetJob.customerName} ${targetJob.serviceType} (${targetJob.priority} priority).\n\n`

  message += `**ANALYSIS:** ${best.techName.split(' ')[0]} is the best fit — `
  const tech = techs.find((t) => t.id === best.techId)
  message += `${tech?.zone || ''} with ${best.driveMinutes} min drive. `
  if (alt) {
    message += `${alt.techName.split(' ')[0]} could also take it at ${formatTime(alt.startTime)} but ${alt.warning.toLowerCase()}.`
  }
  message += '\n\n'

  message += `**RECOMMENDATION:** Assign to ${best.techName.split(' ')[0]} at ${formatTime(best.startTime)}.\n\n`
  message += `**ACTION** (pending confirmation):\n`
  message += `- ASSIGN: ${targetJob.customerName} (${targetJob.serviceType}) → ${best.techName}, ${formatTimeRange(best.startTime, best.endTime)}\n`

  return {
    _reasoning: `Intent: schedule. Job: ${targetJob.id} (${targetJob.customerName}, ${targetJob.serviceType}). Best: ${best.techName} at ${best.startTime}, ${best.driveMinutes} min drive.`,
    status: 'ready_for_preview',
    optimizationParameters: {
      intent: 'schedule',
      previewId: preview.previewId,
      targetJobs: [targetJob.id],
      targetTechs: [best.techId],
      lockedJobs: [],
      hardConstraintsApplied: [`skill_match: ${targetJob.requiredSkill}`],
      softPreferencesApplied: [`minimize_drive_time: ${best.techName} ${best.driveMinutes} min${alt ? ` vs ${alt.techName} ${alt.driveMinutes} min` : ''}`],
      affectedCustomers: [targetJob.customerId],
    },
    dispatcherMessage: message,
    preview,
  }
}

function handleRebalance(
  parsed: ParsedMessage,
  techs: Technician[],
  jobs: Job[],
  unscheduledJobs: Job[]
): CopilotResponse {
  // Find the overloaded tech
  let overloadedTech: Technician | undefined

  if (parsed.techNames.length > 0) {
    overloadedTech = techs.find((t) =>
      parsed.techNames.some((name) =>
        t.name.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(t.name.split(' ')[0].toLowerCase())
      )
    )
  }

  // If no tech specified, find the most loaded one
  if (!overloadedTech) {
    const techHours = techs
      .filter((t) => t.status !== 'sick')
      .map((t) => ({
        tech: t,
        hours: jobs.filter((j) => j.assignedTechId === t.id).reduce((sum, j) => sum + j.duration, 0),
      }))
      .sort((a, b) => b.hours - a.hours)

    overloadedTech = techHours[0]?.tech
  }

  if (!overloadedTech) {
    return {
      _reasoning: 'Rebalance intent but no tech identified',
      status: 'needs_clarification',
      optimizationParameters: null,
      dispatcherMessage: 'Which team or zone should I rebalance? Give me a technician name or zone.',
    }
  }

  const techJobs = jobs.filter((j) => j.assignedTechId === overloadedTech!.id && !j.locked)
  const otherTechs = techs.filter((t) => t.id !== overloadedTech!.id && t.status !== 'sick')

  // Pick 1-2 lower-priority movable jobs
  const movableJobs = techJobs
    .sort((a, b) => {
      const prio = { low: 0, medium: 1, high: 2, urgent: 3 }
      return prio[a.priority] - prio[b.priority]
    })
    .slice(0, 2)

  if (movableJobs.length === 0) {
    return {
      _reasoning: `${overloadedTech.name} has no movable (unlocked) jobs`,
      status: 'infeasible',
      optimizationParameters: null,
      dispatcherMessage: `**UNDERSTANDING:** Rebalance ${overloadedTech.name.split(' ')[0]}'s workload.\n\n**ANALYSIS:** All of ${overloadedTech.name.split(' ')[0]}'s jobs are locked — nothing can be moved.\n\n**RECOMMENDATION:** Unlock a job first if you want to redistribute.`,
    }
  }

  const preview = runOptimizationPreview({
    jobIds: movableJobs.map((j) => j.id),
    technicianIds: otherTechs.map((t) => t.id),
    lockedJobs: jobs.filter((j) => j.locked).map((j) => j.id),
    optimizationGoal: 'balance_workload',
    allJobs: jobs,
    allTechs: techs,
    unscheduledJobs,
  })

  const oldHours = jobs.filter((j) => j.assignedTechId === overloadedTech!.id).reduce((s, j) => s + j.duration, 0)
  const movedHours = preview.proposedAssignments.reduce((s, a) => {
    const job = jobs.find((j) => j.id === a.jobId)
    return s + (job?.duration || 0)
  }, 0)

  let message = `**UNDERSTANDING:** Rebalance ${overloadedTech.name.split(' ')[0]}'s workload (currently ${oldHours}h scheduled).\n\n`
  message += `**ANALYSIS:** Moving ${preview.proposedAssignments.length} job${preview.proposedAssignments.length > 1 ? 's' : ''} (${movedHours}h) to other techs brings ${overloadedTech.name.split(' ')[0]} down to ${oldHours - movedHours}h.\n\n`
  message += `**RECOMMENDATION:** Accept the rebalance below.\n\n`
  message += `**ACTION** (pending confirmation):\n`
  for (const a of preview.proposedAssignments) {
    const job = jobs.find((j) => j.id === a.jobId)
    message += `- ${job?.customerName} (${job?.serviceType}) → ${a.techName}, ${formatTimeRange(a.startTime, a.endTime)}\n`
  }

  return {
    _reasoning: `Intent: rebalance. Overloaded tech: ${overloadedTech.name} (${oldHours}h). Moving ${movableJobs.length} jobs. ${preview.reasoning}`,
    status: preview.proposedAssignments.length > 0 ? 'ready_for_preview' : 'infeasible',
    optimizationParameters: {
      intent: 'rebalance',
      previewId: preview.previewId,
      targetJobs: movableJobs.map((j) => j.id),
      targetTechs: otherTechs.map((t) => t.id),
      lockedJobs: jobs.filter((j) => j.locked).map((j) => j.id),
      hardConstraintsApplied: ['skill_match', 'shift_hours'],
      softPreferencesApplied: ['balance_workload'],
      affectedCustomers: movableJobs.map((j) => j.customerId),
    },
    dispatcherMessage: message,
    preview,
  }
}

function handleReschedule(
  parsed: ParsedMessage,
  techs: Technician[],
  jobs: Job[],
  unscheduledJobs: Job[]
): CopilotResponse {
  // Find the job to reschedule
  const targetJob = jobs.find((j) =>
    parsed.customerNames.some((name) => j.customerName.toLowerCase() === name.toLowerCase())
  )

  if (!targetJob) {
    return {
      _reasoning: 'Reschedule intent but no matching job found',
      status: 'needs_clarification',
      optimizationParameters: null,
      dispatcherMessage: 'Which job do you want to reschedule? I need a customer name.',
    }
  }

  if (targetJob.locked) {
    return {
      _reasoning: `${targetJob.customerName} job is locked`,
      status: 'infeasible',
      optimizationParameters: null,
      dispatcherMessage: `**UNDERSTANDING:** Reschedule the ${targetJob.customerName} job.\n\n**ANALYSIS:** That job is locked and can't be moved. Unlock it first if you want to reschedule.\n\n**RECOMMENDATION:** Unlock the job in the schedule view, then try again.`,
    }
  }

  const availableTechs = techs.filter((t) => t.status !== 'sick')

  const preview = runOptimizationPreview({
    jobIds: [targetJob.id],
    technicianIds: availableTechs.map((t) => t.id),
    optimizationGoal: 'minimize_drive_time',
    allJobs: jobs,
    allTechs: techs,
    unscheduledJobs,
  })

  if (preview.proposedAssignments.length === 0) {
    return {
      _reasoning: `No alternative slot found for ${targetJob.customerName}`,
      status: 'infeasible',
      optimizationParameters: null,
      dispatcherMessage: `**UNDERSTANDING:** Reschedule the ${targetJob.customerName} ${targetJob.serviceType}.\n\n**ANALYSIS:** I couldn't find a better slot. The current assignment might already be optimal.\n\n**RECOMMENDATION:** Keep the current schedule or adjust constraints.`,
    }
  }

  const best = preview.proposedAssignments[0]

  let message = `**UNDERSTANDING:** Reschedule the ${targetJob.customerName} ${targetJob.serviceType}.\n\n`
  message += `**ANALYSIS:** Best option is ${best.techName.split(' ')[0]} at ${formatTimeRange(best.startTime, best.endTime)} (${best.driveMinutes} min drive).\n\n`
  message += `**RECOMMENDATION:** Move to ${best.techName.split(' ')[0]} at ${formatTime(best.startTime)}.\n\n`
  message += `**ACTION** (pending confirmation):\n`
  message += `- MOVE: ${targetJob.customerName} (${targetJob.serviceType}) → ${best.techName}, ${formatTimeRange(best.startTime, best.endTime)}\n`

  return {
    _reasoning: `Intent: reschedule. Job: ${targetJob.id}. ${preview.reasoning}`,
    status: 'ready_for_preview',
    optimizationParameters: {
      intent: 'reschedule',
      previewId: preview.previewId,
      targetJobs: [targetJob.id],
      targetTechs: [best.techId],
      lockedJobs: [],
      hardConstraintsApplied: ['skill_match'],
      softPreferencesApplied: ['minimize_drive_time'],
      affectedCustomers: [targetJob.customerId],
    },
    dispatcherMessage: message,
    preview,
  }
}

function handleQuery(
  parsed: ParsedMessage,
  techs: Technician[],
  jobs: Job[],
  unscheduledJobs: Job[]
): CopilotResponse {
  const state = getScheduleState(techs, jobs, unscheduledJobs)

  const techSummaries = state.technicians.map((t) =>
    `${t.name}: ${t.jobs.length} jobs, ${t.status}${t.availableGaps.length > 0 ? `, gaps: ${t.availableGaps.join(', ')}` : ''}`
  ).join('\n')

  return {
    _reasoning: 'Query intent — returning schedule overview',
    status: 'ready_for_preview',
    optimizationParameters: null,
    dispatcherMessage: `Here's the current schedule overview:\n\n${techSummaries}\n\nUnscheduled jobs: ${state.unscheduled.length}\n\nWhat would you like to do?`,
  }
}
