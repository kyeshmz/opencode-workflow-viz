export type Session = {
  id: string
  parentID?: string
  title: string
  agent: string
  model?: { id: string; providerID: string; variant?: string }
  time: { created: number; updated: number }
  tokens: { input: number; output: number }
  cost: number
  location: { directory: string }
}

export type Workflow = {
  root: Session
  sessions: Session[]
}

export type WorkflowDeclaration = {
  name?: string
  agents?: Record<string, string>
}

export type Declarations = {
  workflows?: Record<
    string,
    WorkflowDeclaration
  >
}

export type SessionState = "running" | "done"

export function workflows(sessions: Session[]): Workflow[] {
  const byID = new Map(sessions.map((session) => [session.id, session]))
  const children = new Map<string, Session[]>()

  for (const session of sessions) {
    if (!session.parentID || !byID.has(session.parentID)) continue
    const siblings = children.get(session.parentID) ?? []
    siblings.push(session)
    children.set(session.parentID, siblings)
  }

  return sessions
    .filter((session) => !session.parentID || !byID.has(session.parentID))
    .map((root) => ({ root, sessions: descendants(root.id, children) }))
    .sort((a, b) => b.root.time.updated - a.root.time.updated)
}

function descendants(id: string, children: Map<string, Session[]>): Session[] {
  const result: Session[] = []
  for (const child of children.get(id) ?? []) {
    result.push(child, ...descendants(child.id, children))
  }
  return result
}

export function displayName(workflow: Workflow, declarations: Declarations): string {
  return declarationFor(workflow.root.id, declarations)?.name ?? workflow.root.title
}

export function declaredWorkflows(workflowList: Workflow[], declarations: Declarations): Workflow[] {
  return workflowList.filter((workflow) => declarationFor(workflow.root.id, declarations))
}

export function renderDiagram(workflow: Workflow, declarations: Declarations, active: Set<string>): string {
  const all = [workflow.root, ...workflow.sessions]
  const children = new Map<string, Session[]>()
  for (const session of all) {
    if (!session.parentID) continue
    const siblings = children.get(session.parentID) ?? []
    siblings.push(session)
    children.set(session.parentID, siblings)
  }

  const declaration = declarationFor(workflow.root.id, declarations)
  const lines: string[] = []
  const visit = (session: Session, prefix: string) => {
    const status = state(session, active)
    const marker = status === "running" ? "● RUNNING" : "✓ DONE"
    lines.push(`${prefix}┌─ ${marker}  ${agentName(session, declaration)}`)
    lines.push(`${prefix}│  ${truncate(session.title, 62)}`)
    lines.push(`${prefix}│  ${modelName(session)}`)
    lines.push(`${prefix}│  activity ${activityBar(session, all)} ${formatNumber(session.tokens.input + session.tokens.output)} tokens`)
    const nested = children.get(session.id) ?? []
    lines.push(`${prefix}└${"─".repeat(72)}`)
    nested.forEach((child, index) => {
      const last = index === nested.length - 1
      lines.push(`${prefix}${last ? "  " : "│ "}  │ delegates`)
      visit(child, `${prefix}${last ? "     " : "│    "}`)
    })
  }
  visit(workflow.root, "")
  return lines.join("\n")
}

function activityBar(session: Session, sessions: Session[]): string {
  const total = session.tokens.input + session.tokens.output
  const maximum = Math.max(1, ...sessions.map((item) => item.tokens.input + item.tokens.output))
  const filled = Math.max(1, Math.round((total / maximum) * 10))
  return `[${"█".repeat(filled)}${"░".repeat(10 - filled)}]`
}

function declarationFor(id: string, declarations: Declarations) {
  return Object.entries(declarations.workflows ?? {}).find(([prefix]) => id.startsWith(prefix))?.[1]
}

function agentName(session: Session, declaration: WorkflowDeclaration | undefined): string {
  const label = Object.entries(declaration?.agents ?? {}).find(([prefix]) => session.id.startsWith(prefix))?.[1]
  return label ?? session.agent
}

export function state(session: Session, active: Set<string>): SessionState {
  return active.has(session.id) ? "running" : "done"
}

export function modelName(session: Session): string {
  if (!session.model) return "model unavailable"
  return session.model.variant ? `${session.model.providerID}/${session.model.id}:${session.model.variant}` : `${session.model.providerID}/${session.model.id}`
}

function truncate(value: string, length: number): string {
  return value.length > length ? `${value.slice(0, length - 3)}...` : value
}

export function shortID(id: string): string {
  return id.slice(0, 12)
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value)
}
