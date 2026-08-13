# OpenCode Workflow Visualizer

Browse tracked OpenCode V2 parent sessions and their subagent trees in a terminal TUI.

```sh
bun install
bun run workflow
```

The TUI uses the local OpenCode service and shows only workflows registered with `/viz`. A workflow is a root session plus every descendant session linked through `parentID`. The diagram shows each agent's model and whether it is `running` or `done`; `done` means the session is absent from OpenCode's active-session list.

## Commands

The project `opencode.jsonc` registers `/viz`. Open the dashboard without changing tracking:

```text
/viz
```

Register the **current session** as a workflow root, with an optional display name:

```text
/viz --add Release readiness review
```

`/viz --add` registers the workflow in `~/.config/opencode/workflow-viz.json`; its existing and future subagents are picked up automatically. OpenCode V2 commands are prompt templates, not TUI extensions, so the dashboard remains a separate terminal process:

```sh
bun run workflow
```

Optional local overrides may give tracked workflows and agents human-readable names in `.opencode/workflow-viz.json`:

```json
{
  "workflows": {
    "ses_006d86aa": {
      "name": "Purchase-to-loss investigation",
      "agents": {
        "ses_006d86aa": "Incident coordinator",
        "ses_006d6afe": "Scoring analyst"
      }
    }
  }
}
```

Keys are session-ID prefixes, so the short IDs shown in the TUI are sufficient. Press `r` after changing the override file to reload it.

With no `/viz` registrations, the TUI intentionally shows no workflows.

- `Up` / `Down`: select a workflow
- `Enter`: inspect its agent tree
- `Esc`: return to the list
- `r`: refresh
- `q`: quit
