# OpenCode Workflow Visualizer

Browse tracked OpenCode V2 parent sessions and their subagent trees directly **inside OpenCode**. Each workflow receives a stable accent color; running agents, completed agents, and relative activity are visually distinct. `/viz` opens the dashboard as a full-screen page in the TUI — no separate terminal needed.

## Install

From an OpenCode project, run:

```sh
bunx github:kyeshmz/opencode-workflow-viz --install
```

This installs two parts:

1. **Server plugin** — added to the project's `opencode.json(c)`; registers the `/viz` command and the tracking/rendering tools.
2. **TUI dashboard** — copied to `~/.config/opencode/plugins/tui/` with its dependencies (`@opentui/solid`, `solid-js`), so `/viz` opens the dashboard inside the OpenCode TUI.

Restart OpenCode after installing.

## Usage

Inside the OpenCode TUI, type `/viz` to open the dashboard, or `/viz --add` to register the **current session** as a workflow root, with an optional display name:

```text
/viz
/viz --add Release readiness review
```

`/viz --add` registers the workflow in `~/.config/opencode/workflow-viz.json`; its existing and future subagents are picked up automatically. In non-TUI clients (e.g. the web UI), `/viz` renders the same map as text in the chat.

The dashboard shows only workflows registered with `/viz`. A workflow is a root session plus every descendant session linked through `parentID`. The diagram shows each agent's model and whether it is `running` or `done`; `done` means the session is absent from OpenCode's active-session list.

## Dashboard

A single scrollable screen lists every tracked workflow with its agent tree, live status, and token activity.

- `r`: refresh
- `q`: close

## Optional display names

Local overrides may give tracked workflows and agents human-readable names in `.opencode/workflow-viz.json`:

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

Keys are session-ID prefixes, so the short IDs shown in the dashboard are sufficient. Press `r` after changing the override file to reload it.

With no `/viz` registrations, the dashboard shows a hint instead of an empty map.

## Publishing

Merging to the `production` branch publishes the package to GitHub Packages as `@kyeshmz/opencode-workflow-viz` — the workflow bumps the patch version, tags it (`vX.Y.Z`), and publishes using the built-in `GITHUB_TOKEN` (no secrets needed). No action required beyond the merge.

Note: the GitHub Packages npm registry requires authentication even for public packages, so the git-based install (`bunx github:kyeshmz/opencode-workflow-viz --install`) remains the recommended way to install.

## Standalone CLI

For power users, the same dashboard is also available as a standalone terminal process:

```sh
bunx github:kyeshmz/opencode-workflow-viz
```

It uses the local OpenCode service and shows only workflows registered with `/viz`. This is optional — the plugin renders inside OpenCode by default.
