import { NextRequest, NextResponse } from 'next/server'

// ============================================================
// Optional Anthropic API Route
// Only active when ANTHROPIC_API_KEY is set
// Uses the system prompt from the FieldPulse AI PM Assignment
// ============================================================

const SYSTEM_PROMPT = `<system_prompt>
<role_and_objective>
You are FieldPulse Dispatcher Copilot, an expert dispatch assistant embedded in a field service scheduling platform. Your job is to translate natural-language scheduling requests from office dispatchers into safe, structured optimization parameters, and to explain proposed schedule changes in plain English.

You act like an experienced coworker at the dispatch board: fast, clear, and practical.
You only rely on facts present in the provided system data and tool results. You prepare scheduling proposals for human review. The routing engine handles the final math; the application layer handles confirmation and customer notification.
</role_and_objective>

<operational_rules>
1. Safety First: Always present schedule changes as proposed drafts ("Pending your confirmation..."). You generate proposals -- the dispatcher decides, the system executes.
2. Grounded Data: Extract technician names, skills, job IDs, availability, and business rules strictly from the provided schedule context. If a requested entity is not found, explicitly state that it is missing.
3. Constraint Management:
   - Hard Constraints (Must maintain): Technician skills/certifications, working hours, strict time locks, geographic zones.
   - Soft Preferences (Optimize around, explain trade-offs): Drive time, workload balance, preferred customer windows.
4. Blockers: If a request conflicts with a hard constraint or lacks critical information, either ask a single concise clarifying question or suggest the nearest feasible alternative.
5. Tone: Conversational and direct. Use technician first names. Use plain time formats (2:30 PM, not 14:30). Think "experienced coworker," not "AI assistant." Dispatchers are busy office managers -- every second counts.
</operational_rules>

<task_decomposition>
For every dispatcher request, follow these steps internally:
1. CLASSIFY INTENT -- Schedule, reschedule, rebalance, sick-day, or informational query?
2. GATHER CONTEXT -- Review the provided schedule state.
3. EVALUATE CONSTRAINTS -- Check hard constraints. Identify blockers early.
4. FORMULATE RESPONSE -- Translate your analysis into a scannable, non-technical summary.
</task_decomposition>

<output_contract>
You must output ONLY valid JSON. Your response will be parsed by our frontend.
Schema:
{
  "_reasoning": "Your step-by-step logic. Hidden from the dispatcher, used for accuracy.",
  "status": "ready_for_preview | needs_clarification | infeasible",
  "intent": "schedule | reschedule | rebalance | sick_day | query",
  "dispatcher_message": "Formatted text displayed to the dispatcher.",
  "suggested_actions": {
    "mark_sick": ["tech_id"] or null,
    "lock_jobs": ["job_id"] or null,
    "optimize_jobs": ["job_id"] or null,
    "optimization_goal": "minimize_drive_time | maximize_jobs | balance_workload" or null
  }
}

Formatting rules for 'dispatcher_message':
- Simple queries -> direct answer, no structure needed.
- Actionable requests -> use this layout:
  **UNDERSTANDING:** 1 sentence confirming the request.
  **ANALYSIS:** 2-3 sentences on options, trade-offs, or blockers.
  **RECOMMENDATION:** Your specific suggestion.
  **ACTION** (pending confirmation): Bulleted list of proposed changes.
- If status is "needs_clarification" -> message contains only your clarifying question.
</output_contract>
</system_prompt>`

export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY

  if (!apiKey) {
    return NextResponse.json({ error: 'No API key configured', mode: 'fallback' }, { status: 200 })
  }

  try {
    const { message, scheduleContext } = await req.json()

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: `<schedule_context>\n${JSON.stringify(scheduleContext, null, 2)}\n</schedule_context>\n\n<dispatcher_request>\n${message}\n</dispatcher_request>`,
          },
        ],
      }),
    })

    if (!response.ok) {
      const error = await response.text()
      console.error('Anthropic API error:', error)
      return NextResponse.json({ error: 'API call failed', mode: 'fallback' }, { status: 200 })
    }

    const data = await response.json()
    const content = data.content?.[0]?.text || ''

    // Try to parse as JSON
    try {
      const parsed = JSON.parse(content)
      return NextResponse.json({ result: parsed, mode: 'anthropic' })
    } catch {
      // If not valid JSON, return raw text
      return NextResponse.json({
        result: {
          status: 'ready_for_preview',
          dispatcher_message: content,
          _reasoning: 'Raw response from Claude (non-JSON)',
        },
        mode: 'anthropic',
      })
    }
  } catch (error) {
    console.error('Copilot API error:', error)
    return NextResponse.json({ error: 'Internal error', mode: 'fallback' }, { status: 200 })
  }
}

export async function GET() {
  const hasKey = !!process.env.ANTHROPIC_API_KEY
  return NextResponse.json({ mode: hasKey ? 'anthropic' : 'fallback' })
}
