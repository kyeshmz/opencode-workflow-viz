#!/usr/bin/env bun
import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join, resolve } from "node:path"
import { applyEdits, modify, parse } from "jsonc-parser"

const directory = resolve(process.cwd())
const configDir = join(homedir(), ".config", "opencode")
const tuiDir = join(configDir, "plugins", "tui")

const install = Bun.spawn(
  ["/bin/zsh", "-lic", `cd ${JSON.stringify(directory)} && bun add github:kyeshmz/opencode-workflow-viz`],
  { stdout: "inherit", stderr: "inherit" },
)
if ((await install.exited) !== 0) throw new Error("Could not install opencode-workflow-viz into this project")

const configPath = existsSync(join(directory, "opencode.jsonc"))
  ? join(directory, "opencode.jsonc")
  : existsSync(join(directory, "opencode.json"))
    ? join(directory, "opencode.json")
    : join(directory, "opencode.jsonc")

const original = existsSync(configPath) ? await readFile(configPath, "utf8") : '{\n  "$schema": "https://opencode.ai/config.json"\n}\n'
const parsed = parse(original) as { plugins?: unknown[] }
let updated = original

const plugin = "./node_modules/@kyeshmz/opencode-workflow-viz/src/plugin.ts"
if (!Array.isArray(parsed.plugins) || !parsed.plugins.includes(plugin)) {
  updated = applyEdits(updated, modify(updated, ["plugins"], [...(parsed.plugins ?? []), plugin], { formattingOptions: { insertSpaces: true, tabSize: 2 } }))
}
await writeFile(configPath, updated)

await mkdir(tuiDir, { recursive: true })
const source = join(import.meta.dir)
const tuiSource = await readFile(join(source, "tui.tsx"), "utf8")
await writeFile(
  join(tuiDir, "workflow-viz.tsx"),
  tuiSource.replace('from "./workflows.js"', 'from "./workflow-viz-workflows.js"'),
)
await writeFile(join(tuiDir, "workflow-viz-workflows.ts"), await readFile(join(source, "workflows.ts"), "utf8"))

if (!existsSync(join(tuiDir, "package.json"))) {
  await writeFile(join(tuiDir, "package.json"), '{\n  "name": "opencode-tui-plugins",\n  "private": true\n}\n')
}
const deps = Bun.spawn(["bun", "add", "@opentui/solid", "solid-js"], { cwd: tuiDir, stdout: "inherit", stderr: "inherit" })
if ((await deps.exited) !== 0) throw new Error("Could not install the Workflow Maps TUI dependencies")

console.log(`Installed the server plugin in ${configPath}`)
console.log(`Installed the Workflow Maps dashboard in ${join(tuiDir, "workflow-viz.tsx")}`)
console.log("Restart OpenCode, then use /viz to open the dashboard inside OpenCode, or /viz --add <name> to track this session.")
