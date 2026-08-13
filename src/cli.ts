#!/usr/bin/env bun
import readline from "node:readline"
import { OpenCode } from "@opencode-ai/client"
import { Service } from "@opencode-ai/client/service"
import { declaredWorkflows, displayName, formatNumber, modelName, renderDiagram, state, workflows, type Declarations, type Session } from "./workflows.js"

async function load(config: Declarations) {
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
  return {
    sessions: detailed,
    active: new Set(Object.keys((active.data ?? {}) as Record<string, unknown>)),
  }
}

type Screen = "list" | "detail"

let all = workflows([])
let cursor = 0
let screen: Screen = "list"
let loading = false
let declarations: Declarations = {}
let active = new Set<string>()

const accents = [33, 39, 45, 75, 81, 111, 141, 177, 208, 214]

function accent(id: string): number {
  let value = 0
  for (const character of id) value = (value * 31 + character.charCodeAt(0)) >>> 0
  return accents[value % accents.length]!
}

function paint(value: string, color: number, bold = false): string {
  return `\x1b[${bold ? "1;" : ""}38;5;${color}m${value}\x1b[0m`
}

async function loadDeclarations() {
  const global = Bun.file(`${process.env.HOME}/.config/opencode/workflow-viz.json`)
  const local = Bun.file(".opencode/workflow-viz.json")
  const files = [global, local]
  const values = await Promise.all(
    files.map(async (file) => (await file.exists() ? (JSON.parse(await file.text()) as Declarations) : {})),
  )
  return {
    workflows: Object.assign({}, ...values.map((value) => value.workflows ?? {})),
  }
}

function draw() {
  process.stdout.write("\x1b[2J\x1b[H\x1b[?25l")
  const width = process.stdout.columns || 100
  if (screen === "detail") {
    const workflow = all[cursor]
    if (!workflow) return
    const totalTokens = [workflow.root, ...workflow.sessions].reduce(
      (total, session) => total + session.tokens.input + session.tokens.output,
      0,
    )
    const running = [workflow.root, ...workflow.sessions].filter((session) => state(session, active) === "running").length
    const color = accent(workflow.root.id)
    console.log(`${paint("  WORKFLOW MAP", color, true)}  \x1b[2m${workflow.root.id.slice(0, 12)}\x1b[0m`)
    console.log(paint("━".repeat(width), color))
    console.log(`\n  \x1b[1m${displayName(workflow, declarations)}\x1b[0m`)
    console.log(`  \x1b[32m● ${running} running\x1b[0m  \x1b[2m${workflow.sessions.length + 1} agents · ${formatNumber(totalTokens)} tokens\x1b[0m\n`)
    colorizeDiagram(renderDiagram(workflow, declarations, active), color).forEach((line) => console.log(`  ${line}`))
    console.log(`\n  \x1b[2m● RUNNING  ✓ DONE  activity = relative token volume, not task completion\x1b[0m`)
    console.log(`  \x1b[2m${workflow.root.location.directory}\x1b[0m`)
    console.log("\n  \x1b[7m Esc \x1b[0m back   \x1b[7m r \x1b[0m refresh   \x1b[7m q \x1b[0m quit")
    return
  }

  console.log("\x1b[1;36m  WORKFLOW MAPS\x1b[0m  \x1b[2mOpenCode multi-agent visualizer\x1b[0m")
  console.log(`\x1b[36m${"━".repeat(width)}\x1b[0m`)
  console.log(loading ? "\n  Refreshing...\n" : `\n  \x1b[1m${all.length}\x1b[0m declared workflows\n`)
  const height = Math.max(1, (process.stdout.rows || 24) - 6)
  const start = Math.max(0, Math.min(cursor - Math.floor(height / 2), all.length - height))
  for (const [index, workflow] of all.slice(start, start + height).entries()) {
    const actualIndex = start + index
    const totalTokens = [workflow.root, ...workflow.sessions].reduce(
      (total, session) => total + session.tokens.input + session.tokens.output,
      0,
    )
    const selected = actualIndex === cursor
    const marker = selected ? "›" : " "
    const title = truncate(displayName(workflow, declarations), Math.max(20, width - 45))
    const live = state(workflow.root, active) === "running"
    const color = accent(workflow.root.id)
    const badge = live ? "\x1b[32m● LIVE\x1b[0m" : "\x1b[2m✓ DONE\x1b[0m"
    console.log(`${selected ? `\x1b[48;5;${color}m` : ""}${paint(marker, color, true)} ${badge}  \x1b[1m${title}\x1b[0m${selected ? "\x1b[0m" : ""}`)
    console.log(`     \x1b[2m${workflow.root.agent} · ${modelName(workflow.root)} · ${workflow.sessions.length} subagents · ${formatDate(workflow.root.time.updated)}\x1b[0m`)
  }
  console.log("\n  \x1b[7m ↑↓ \x1b[0m select   \x1b[7m Enter \x1b[0m inspect   \x1b[7m r \x1b[0m refresh   \x1b[7m q \x1b[0m quit")
}

function colorizeDiagram(diagram: string, color: number): string[] {
  return diagram.split("\n").map((line) => {
    if (line.includes("● RUNNING")) return `\x1b[32m${line}\x1b[0m`
    if (line.includes("✓ DONE")) return `\x1b[2m${line}\x1b[0m`
    if (line.includes("activity")) return line.replace(/\[.*\]/, (bar) => paint(bar, color))
    if (/^[ │]*[┌└]/.test(line) || line.includes("delegates")) return paint(line, color)
    return line
  })
}

function truncate(value: string, length: number): string {
  return value.length > length ? `${value.slice(0, length - 3)}...` : value
}

function formatDate(value: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(value)
}

async function refresh() {
  loading = true
  draw()
  const config = await loadDeclarations()
  const result = await load(config)
  active = result.active
  declarations = config
  all = workflows(result.sessions)
  cursor = Math.min(cursor, Math.max(0, all.length - 1))
  loading = false
  draw()
}

function close() {
  process.stdin.setRawMode(false)
  process.stdin.pause()
  process.stdout.write("\x1b[?25h\x1b[0m\n")
  process.exit(0)
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("oc-workflow requires an interactive terminal")
  }

  readline.emitKeypressEvents(process.stdin)
  process.stdin.setRawMode(true)
  process.stdin.resume()
  process.stdin.on("keypress", (_input, key) => {
    if (key.ctrl && key.name === "c") return close()
    if (key.name === "q") return close()
    if (key.name === "r") return void refresh()
    if (screen === "detail" && key.name === "escape") {
      screen = "list"
      return draw()
    }
    if (screen === "list" && key.name === "down") {
      cursor = Math.min(cursor + 1, all.length - 1)
      return draw()
    }
    if (screen === "list" && key.name === "up") {
      cursor = Math.max(cursor - 1, 0)
      return draw()
    }
    if (screen === "list" && key.name === "return" && all[cursor]) {
      screen = "detail"
      return draw()
    }
  })
  process.stdout.on("resize", draw)
  await refresh()
}

main().catch((error: unknown) => {
  process.stdout.write("\x1b[?25h\x1b[0m")
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
