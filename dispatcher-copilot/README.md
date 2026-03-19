# Dispatcher Copilot — FieldPulse AI Prototype

A fully functional prototype of an AI-Powered Route & Schedule Optimization system for field service dispatchers. Built as a companion to the FieldPulse AI Product Management Assignment.

## Quick Start

```bash
cd dispatcher-copilot
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. Works immediately with no API keys.

## Architecture

```
src/
  app/
    page.tsx              — Main layout: schedule grid + copilot panel
    api/copilot/route.ts  — Optional Anthropic API route
  components/
    schedule-grid.tsx     — Calendar grid (techs x hourly columns)
    job-card.tsx          — Job blocks with visual states
    copilot-panel.tsx     — Right sidebar chat + structured responses
    optimizer-toolbar.tsx — Manual optimization controls
    preview-banner.tsx    — Active preview indicator
    unscheduled-jobs.tsx  — Pending jobs tray
  lib/
    types.ts              — TypeScript types (aligned with PDF tool schemas)
    mock-data.ts          — 6 technicians, 18 scheduled + 5 unscheduled jobs
    optimizer.ts          — Greedy scoring engine + preview generation
    copilot.ts            — Intent parser + response builder
    scheduling-utils.ts   — Distance, gap-finding, slot-fitting helpers
  store/
    schedule-store.ts     — Zustand store (committed + preview state)
```

## How the Mock Optimizer Works

The optimizer uses a **greedy heuristic** that produces believable results for demos:

1. **Hard constraints first**: skill match, shift hours, locked jobs, sick tech exclusion
2. **Score candidates**: for each unassigned job, score all valid tech+slot combinations by:
   - Travel distance (Euclidean on pseudo-coordinates)
   - Workload balance (prefer techs with fewer scheduled hours)
   - Time window fit (penalize slots outside customer arrival window)
   - Zone bonus (same zone = +15 score)
   - Stability bonus (keeping existing assignment = +20 score)
3. **Pick best** scoring assignment per job (priority order: urgent > high > medium > low)
4. **Return preview** — never commits directly

The optimizer supports three goals:
- `minimize_drive_time` — lowest travel score wins
- `maximize_jobs` — favor fitting jobs with slight drive penalty
- `balance_workload` — prefer less-loaded technicians

## How Fallback AI Mode Works (Default)

The copilot works **fully offline with no API key** using a deterministic keyword-based parser:

1. **Intent classification** — keyword matching:
   - "sick" / "called in" → `sick_day`
   - "rebalance" / "overloaded" → `rebalance`
   - "fit in" / "schedule" / "new" → `schedule`
   - "move" / "reschedule" → `reschedule`

2. **Entity extraction** — matches technician names, customer names, service types, lock requests ("keep the X install"), and time hints

3. **Ambiguity detection** — if multiple jobs match a customer name for a reschedule request, the copilot asks a clarifying question instead of guessing

4. **Response format** — follows the PDF's output contract:
   - `_reasoning` — internal logic (hidden from dispatcher)
   - `status` — ready_for_preview | needs_clarification | infeasible
   - `dispatcher_message` — structured with **UNDERSTANDING**, **ANALYSIS**, **RECOMMENDATION**, **ACTION** sections

## How Optional Anthropic Mode Works

If you set `ANTHROPIC_API_KEY` in a `.env.local` file:

```bash
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env.local
```

The app will:
1. Send dispatcher messages to Claude via the `/api/copilot` route
2. Use the **exact system prompt** from Section 2.2.1 of the PM assignment PDF
3. Claude handles natural language parsing + polished explanations
4. The **local optimizer still does all scheduling math** — Claude never directly mutates state
5. Falls back to local parser on API errors

The copilot panel header shows "Mock AI" or "Claude AI" to indicate the active mode.

## Sample Prompts to Try

### 1. Sick Employee Coverage
```
Jake called in sick today. Move his stuff around but keep the Williams install.
```
Expected: Jake marked sick, Anderson and Garcia jobs redistributed, Williams stays locked.

### 2. New Urgent Job Scheduling
```
Fit in a high-priority HVAC repair for Davis this afternoon.
```
Expected: Davis HVAC repair assigned to Maria Santos (best drive time + open afternoon).

### 3. Workload Rebalance
```
Rebalance the north zone so Marcus isn't overloaded.
```
Expected: 1-2 jobs moved off Marcus, workload hours reduced.

### 4. Clarification (Ambiguous Request)
```
Move the Davis job to later.
```
Expected: Copilot identifies 3 "Davis" jobs and asks which one — no hallucination.

## Key Features

- **Committed vs Preview state separation** — all changes are proposals first
- **Accept / Modify / Reject** flow on every preview
- **Visual states**: locked jobs (lock icon + ring), sick tech (red row), preview moves (dashed purple border), new assignments (green border), ghost cards (faded originals)
- **Manual optimizer** — select goal + run preview for all unscheduled jobs
- **Mark Tech Sick** — dropdown + button in toolbar
- **Lock/unlock jobs** — click any job card to toggle
- **Reset Data** — return to seed state anytime

## Tech Stack

- Next.js 16 (App Router) + TypeScript
- Tailwind CSS v4
- Zustand for state management
- No database, no auth — all local mock data

## Seeded Data

- **6 technicians**: Jake Rivera (HVAC), Maria Santos (HVAC/Electrical), Marcus Thompson (Electrical), Sarah Kim (Plumbing), David Chen (HVAC/Plumbing), Lisa Park (Electrical)
- **18 scheduled jobs** across HVAC, Electrical, Plumbing, Gas Line
- **5 unscheduled jobs** including the high-priority Davis HVAC repair
- **Atlanta metro zones**: North Atlanta, Midtown, South Atlanta, West Atlanta
