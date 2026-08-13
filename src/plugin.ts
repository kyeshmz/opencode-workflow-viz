import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { Plugin } from "@opencode-ai/plugin"

type Registry = {
  workflows?: Record<string, { name?: string; agents?: Record<string, string> }>
}

const registryFile = join(homedir(), ".config", "opencode", "workflow-viz.json")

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
    await ctx.tool.transform((tools) => {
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
    })
  },
})
