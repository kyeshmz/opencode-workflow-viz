/** @jsxImportSource @opentui/solid */
import type { Plugin } from "@opencode-ai/plugin/tui"
import type { SessionInfo } from "@opencode-ai/client"
import { For, Show, createEffect, createMemo, createRoot, createSignal, onCleanup, onMount } from "solid-js"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import {
  declaredWorkflows,
  displayName,
  renderWorkflowBlock,
  workflows,
  type Declarations,
  type Session,
  type Workflow,
} from "./workflows.js"

const ID = "opencode.workflow-viz"
const ROUTE = "workflow-viz"
const MODE = "workflow-viz"
const REGISTRY = join(homedir(), ".config", "opencode", "workflow-viz.json")

type Registry = {
  workflows?: Record<string, { name?: string; agents?: Record<string, string> }>
}

type Store = {
  declarations: () => Declarations
  list: () => Workflow[]
  running: () => Set<string>
  cursor: () => number
  setCursor: (update: number | ((value: number) => number)) => void
  refresh: () => Promise<void>
}

type Theme = {
  text: string
  muted: string
  success: string
  accent: string
}

function toSession(info: SessionInfo): Session {
  return {
    id: info.id,
    parentID: info.parentID,
    title: info.title ?? info.id,
    agent: info.agent ?? "agent",
    model: info.model,
    time: { created: info.time.created, updated: info.time.updated },
    tokens: { input: info.tokens.input, output: info.tokens.output },
    cost: info.cost,
    location: { directory: info.location.directory },
  }
}

function themeOf(ctx: Plugin.Context): Theme {
  const theme = (ctx.theme ?? {}) as Record<string, any>
  const text = theme.text ?? {}
  const hue = theme.hue ?? {}
  const accent = Array.isArray(hue.accent) ? hue.accent[theme.mode === "light" ? 800 : 200] : undefined
  return {
    text: text.default ?? "#f0f0f0",
    muted: text.subdued ?? "#a5a5a5",
    success: text.feedback?.success?.default ?? "#4cc38a",
    accent: accent ?? "#5f87ff",
  }
}

function diagramColor(line: string, theme: Theme): string {
  if (line.includes("● RUNNING")) return theme.success
  if (line.includes("✓ DONE")) return theme.muted
  if (line.includes("activity")) return theme.accent
  if (/^[ │]*[┌└]/.test(line) || line.includes("delegates")) return theme.accent
  return theme.text
}

async function loadDeclarations(ctx: Plugin.Context): Promise<Declarations> {
  const files = [REGISTRY]
  if (ctx.location?.directory) files.push(join(ctx.location.directory, ".opencode", "workflow-viz.json"))
  const values = await Promise.all(
    files.map(async (file) => {
      try {
        return JSON.parse(await readFile(file, "utf8")) as Declarations
      } catch {
        return {}
      }
    }),
  )
  return { workflows: Object.assign({}, ...values.map((value) => value.workflows ?? {})) }
}

async function registerWorkflow(root: string, name?: string) {
  let registry: Registry = {}
  try {
    registry = JSON.parse(await readFile(REGISTRY, "utf8")) as Registry
  } catch {
    // first registration
  }
  registry.workflows ??= {}
  registry.workflows[root] = { ...registry.workflows[root], name: name || undefined }
  await mkdir(dirname(REGISTRY), { recursive: true })
  const temporary = `${REGISTRY}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(registry, null, 2)}\n`)
  await rename(temporary, REGISTRY)
}

async function unregisterWorkflow(root: string) {
  let registry: Registry = {}
  try {
    registry = JSON.parse(await readFile(REGISTRY, "utf8")) as Registry
  } catch {
    return
  }
  if (!registry.workflows?.[root]) return
  delete registry.workflows[root]
  await mkdir(dirname(REGISTRY), { recursive: true })
  const temporary = `${REGISTRY}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(registry, null, 2)}\n`)
  await rename(temporary, REGISTRY)
}

function syncChildren(ctx: Plugin.Context, sessionID: string): Promise<void> {
  const sync = ctx.data.session.sync as unknown as (id: string, options?: { children?: boolean }) => Promise<void>
  return sync(sessionID, { children: true }).catch(() => {})
}

function createStore(ctx: Plugin.Context): Store {
  const [declarations, setDeclarations] = createSignal<Declarations>({})
  const [sessions, setSessions] = createSignal<Session[]>([])
  const [running, setRunning] = createSignal<Set<string>>(new Set())
  const [cursor, setCursor] = createSignal(0)

  const list = createMemo(() => declaredWorkflows(workflows(sessions()), declarations()))

  createEffect(() => {
    let all: SessionInfo[] = []
    try {
      all = ctx.data.session.list()
    } catch {
      // data store not ready yet
    }
    setSessions(all.map(toSession))
    setRunning(new Set(all.filter((session) => ctx.data.session.status(session.id) === "running").map((session) => session.id)))
    setCursor((value) => Math.min(value, Math.max(0, list().length - 1)))
  })

  let refreshing = false
  const refresh = async () => {
    if (refreshing) return
    refreshing = true
    try {
      const next = await loadDeclarations(ctx)
      setDeclarations(next)
      await Promise.all(Object.keys(next.workflows ?? {}).map((id) => syncChildren(ctx, id)))
    } finally {
      refreshing = false
    }
  }

  return { declarations, list, running, cursor, setCursor, refresh }
}

async function open(ctx: Plugin.Context, store: Store, input?: string) {
  const raw = (input ?? "").trim().replace(/^\/?viz\s*/, "")
  if (raw.startsWith("--add")) {
    const name = raw.replace(/^--add\s*/, "").trim() || undefined
    const tab = ctx.ui.tabs.list().find((item) => item.active)
    const route = ctx.ui.router.current()
    const sessionID = tab?.sessionID ?? (route.type === "session" ? route.sessionID : undefined)
    if (!sessionID) {
      ctx.ui.toast.show({ variant: "error", title: "Workflow Maps", message: "No active session to track" })
    } else {
      const root = ctx.data.session.root(sessionID) || sessionID
      await registerWorkflow(root, name)
      ctx.ui.toast.show({
        variant: "success",
        title: "Workflow Maps",
        message: `Tracking session${name ? ` as "${name}"` : ""}`,
      })
    }
  }
  ctx.ui.router.navigate({ type: "plugin", name: ROUTE })
  void store.refresh()
}

function GlobalCommands(props: { ctx: Plugin.Context; store: Store }) {
  const { ctx, store } = props
  ctx.keymap.layer(() => ({
    commands: [
      {
        id: "workflow-viz.open",
        title: "Workflow Maps",
        description: "Open the Workflow Maps dashboard inside OpenCode",
        group: "Plugin",
        palette: true,
        slash: { name: "viz", arguments: true },
        run: (input) => void open(ctx, store, input),
      },
    ],
  }))
  return null
}

function Dashboard(props: { ctx: Plugin.Context; store: Store }) {
  const { ctx, store } = props
  const theme = themeOf(ctx)
  const popMode = ctx.keymap.mode.push(MODE)
  onCleanup(popMode)

  const [now, setNow] = createSignal(Date.now())
  let scrollRef: { scrollTop: number } | undefined
  const resetScroll = () => {
    if (scrollRef) scrollRef.scrollTop = 0
  }

  ctx.keymap.layer(() => ({
    mode: MODE,
    commands: [
      {
        id: "workflow-viz.left",
        title: "Previous workflow",
        bind: "left",
        run: () => {
          store.setCursor(Math.max(0, store.cursor() - 1))
          resetScroll()
        },
      },
      {
        id: "workflow-viz.right",
        title: "Next workflow",
        bind: "right",
        run: () => {
          store.setCursor(Math.min(store.list().length - 1, store.cursor() + 1))
          resetScroll()
        },
      },
      {
        id: "workflow-viz.delete",
        title: "Remove workflow from Workflow Maps",
        bind: "x",
        run: () => {
          const workflow = store.list()[store.cursor()]
          if (!workflow) return
          void unregisterWorkflow(workflow.root.id).then(() => {
            ctx.ui.toast.show({
              variant: "success",
              title: "Workflow Maps",
              message: `Removed "${displayName(workflow, store.declarations())}"`,
            })
            void store.refresh()
          })
        },
      },
      {
        id: "workflow-viz.refresh",
        title: "Refresh",
        bind: "r",
        run: () => void store.refresh(),
      },
      {
        id: "workflow-viz.close",
        title: "Close Workflow Maps",
        bind: "q",
        run: () => ctx.ui.router.navigate({ type: "home" }),
      },
    ],
  }))
  onMount(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000)
    onCleanup(() => clearInterval(timer))
    void store.refresh()
  })

  const block = createMemo(() => {
    const workflow = store.list()[store.cursor()]
    if (!workflow) return []
    return renderWorkflowBlock(workflow, store.cursor(), store.declarations(), store.running(), now())
  })

  return (
    <box width="100%" height="100%" flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} paddingBottom={1}>
      <box flexDirection="row" justifyContent="space-between" paddingBottom={1}>
        <box flexDirection="row" gap={1}>
          <text fg={theme.accent}>
            <b>WORKFLOW MAPS</b>
          </text>
          <text fg={theme.muted}>OpenCode multi-agent visualizer</text>
        </box>
        <text fg={theme.muted}>
          {store.list().length > 0 ? (
            <span>
              <span style={{ fg: theme.accent }}>
                <b>{store.cursor() + 1}</b>
              </span>{" "}
              of {store.list().length}
            </span>
          ) : (
            "0 tracked"
          )}
        </text>
      </box>
      <Show when={block().length > 0} fallback={<text fg={theme.muted}>No workflows tracked yet — run /viz --add &lt;name&gt; to track the current session</text>}>
        <text fg={theme.accent} attributes={1}>
          {block()[0]}
        </text>
        <text fg={theme.muted}>{block()[1]}</text>
        <box border borderColor={theme.muted} flexGrow={1} paddingLeft={1} marginTop={1}>
          <scrollbox width="100%" height="100%" ref={(el: { scrollTop: number }) => (scrollRef = el)}>
            <box flexDirection="column">
              <For each={block().slice(2)}>{(line) => <text fg={diagramColor(line, theme)}>{line}</text>}</For>
            </box>
          </scrollbox>
        </box>
      </Show>
      <box flexDirection="row" gap={3} paddingTop={1}>
        <text fg={theme.muted}>← → switch</text>
        <text fg={theme.muted}>x delete</text>
        <text fg={theme.muted}>r refresh</text>
        <text fg={theme.muted}>q close</text>
        <text fg={theme.muted}>● running · ✓ done · activity = relative token volume</text>
      </box>
    </box>
  )
}

const setup = (ctx: Plugin.Context) => {
  const dispose = createRoot((dispose) => {
    const store = createStore(ctx)

    ctx.ui.slot({
      append: "app",
      render: () => <GlobalCommands ctx={ctx} store={store} />,
    })

    ctx.ui.router.register({
      name: ROUTE,
      render: () => <Dashboard ctx={ctx} store={store} />,
    })
  })
  return dispose
}

export default { id: ID, setup } satisfies Plugin.Definition
