import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { Plugin } from "@opencode-ai/plugin"
import { loadDeclarations, loadWorkflows } from "./load.js"
import { declaredWorkflows, renderOverview, workflows } from "./workflows.js"

type Registry = {
  workflows?: Record<string, { name?: string; agents?: Record<string, string> }>
}

const registryFile = join(homedir(), ".config", "opencode", "workflow-viz.json")
const vizCommand = {
  description: "Track this workflow or show Workflow Maps",
  template:
    "The user invoked /viz with these arguments:\n\n$ARGUMENTS\n\n" +
    "If the arguments begin with --add, call the workflow-viz.track tool exactly once to register the current session in Workflow Maps, using everything after --add as its concise display name when present.\n" +
    "Otherwise, call the workflow-viz.render tool exactly once and present its output to the user. Never suggest running separate scripts or other terminals — the map renders here.",
}

async function register(sessionID: string, name: string | undefined) {
  let registry: Registry = {}
  try {
    registry = JSON.parse(await readFile(registryFile, "utf8")) as Registry
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error
  }
  registry.workflows ??= {}
  registry.workflows[sessionID] = { ...registry.workflows[sessionID], name: name || undefined }
  await mkdir(dirname(registryFile), { recursive: true })
  const temporary = `${registryFile}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(registry, null, 2)}\n`)
  await rename(temporary, registryFile)
}

export default Plugin.define({
  id: "opencode.workflow-viz",
  setup: async (ctx) => {
    await Promise.all([
      ctx.command.transform((commands) => {
        commands.update("viz", (command) => {
          command.description = vizCommand.description
          command.template = vizCommand.template
        })
      }),
      ctx.tool.transform((tools) => {
        tools.add(
          {
            name: "workflow-viz.track",
            description: "Add the current OpenCode workflow to Workflow Maps. Use this exactly once when the user runs /viz --add. Optionally give it a concise display name.",
            input: {
              type: "object",
              properties: { name: { type: "string", description: "Optional workflow display name" } },
              additionalProperties: false,
            },
            options: { codemode: false },
            execute: async (input, tool) => {
              const name = typeof input === "object" && input !== null && "name" in input ? input.name : undefined
              await register(tool.sessionID, typeof name === "string" ? name.trim() : undefined)
              return { content: `Workflow Maps is now tracking this session${name ? ` as: ${name}` : ""}.` }
            },
          },
        )
        tools.add({
          name: "workflow-viz.render",
          description: "Render the Workflow Maps overview: every tracked workflow with its agent tree, live status, and token activity. Use this when the user runs /viz.",
          input: {
            type: "object",
            properties: {},
            additionalProperties: false,
          },
          options: { codemode: false },
          execute: async () => {
            try {
              const config = await loadDeclarations(process.cwd())
              const { sessions, active } = await loadWorkflows(config)
              const overview = renderOverview(declaredWorkflows(workflows(sessions), config), config, active)
              return { content: overview }
            } catch (error) {
              return {
                content: `Workflow Maps could not load session data: ${error instanceof Error ? error.message : String(error)}`,
              }
            }
          },
        })
      }),
    ])
  },
})
