import { OpenCode } from "@opencode-ai/client"
import { Service } from "@opencode-ai/client/service"
import { declaredWorkflows, workflows, type Declarations, type Session } from "./workflows.js"

export async function loadWorkflows(config: Declarations) {
  const endpoint = await Service.ensure()
  const client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) })
  const [sessions, active] = await Promise.all([client.session.list(), client.session.active()])
  const selected = declaredWorkflows(workflows((sessions.data ?? []) as Session[]), config)
  const sessionIDs = selected.flatMap((workflow) => [workflow.root, ...workflow.sessions].map((session) => session.id))
  const detailed = await Promise.all(
    sessionIDs.map(async (sessionID) => {
      const response = await client.session.get({ sessionID })
      return response as Session
    }),
  )
  const map =
    active && typeof active === "object" && "data" in active && (active as { data?: unknown }).data !== undefined
      ? ((active as { data: unknown }).data as Record<string, unknown>)
      : (active as Record<string, unknown>)
  return {
    sessions: detailed,
    active: new Set(Object.keys(map ?? {})),
  }
}

export async function loadDeclarations(cwd: string): Promise<Declarations> {
  const global = Bun.file(`${process.env.HOME}/.config/opencode/workflow-viz.json`)
  const local = Bun.file(`${cwd}/.opencode/workflow-viz.json`)
  const files = [global, local]
  const values = await Promise.all(
    files.map(async (file) => (await file.exists() ? (JSON.parse(await file.text()) as Declarations) : {})),
  )
  return {
    workflows: Object.assign({}, ...values.map((value) => value.workflows ?? {})),
  }
}
