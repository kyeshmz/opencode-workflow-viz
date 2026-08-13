#!/usr/bin/env bun
import { existsSync } from "node:fs"
import { readFile, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { applyEdits, modify, parse } from "jsonc-parser"

const directory = resolve(process.argv[2] ?? process.cwd())
const configPath = existsSync(join(directory, "opencode.jsonc"))
  ? join(directory, "opencode.jsonc")
  : existsSync(join(directory, "opencode.json"))
    ? join(directory, "opencode.json")
    : join(directory, "opencode.jsonc")

const vizCommand = {
  description: "Track this workflow or open Workflow Maps",
  template:
    "If the arguments begin with --add, call the workflow-viz tracking tool exactly once to add this current workflow to Workflow Maps. Use everything after --add as its concise display name when present. Otherwise do not call any tools. Tell the user to open Workflow Maps in another terminal with: bunx oc-workflow.",
}

const install = Bun.spawn([process.execPath, "add", "github:kyeshmz/opencode-workflow-viz"], { cwd: directory, stdout: "inherit", stderr: "inherit" })
if ((await install.exited) !== 0) throw new Error("Could not install opencode-workflow-viz into this project")

const original = existsSync(configPath) ? await readFile(configPath, "utf8") : '{\n  "$schema": "https://opencode.ai/config.json"\n}\n'
const config = parse(original) as { plugins?: unknown[]; commands?: Record<string, unknown> }
let updated = original

const plugin = "./node_modules/opencode-workflow-viz/src/plugin.ts"
if (!Array.isArray(config.plugins) || !config.plugins.includes(plugin)) {
  updated = applyEdits(updated, modify(updated, ["plugins"], [...(config.plugins ?? []), plugin], { formattingOptions: { insertSpaces: true, tabSize: 2 } }))
}

const refreshed = parse(updated) as { commands?: Record<string, unknown> }
if (!refreshed.commands?.viz) {
  updated = applyEdits(updated, modify(updated, ["commands", "viz"], vizCommand, { formattingOptions: { insertSpaces: true, tabSize: 2 } }))
}

await writeFile(configPath, updated)
console.log(`Installed OpenCode Workflow Visualizer in ${configPath}`)
console.log("Restart OpenCode, then use /viz or /viz --add <name>.")
