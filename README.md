# claude-code-mods

Two small mods for [Claude Code](https://claude.com/claude-code), built test-first.

| Mod | What it does |
|---|---|
| [tracker](tracker/) | A live band above the prompt: what each helper (subagent) is doing, and the tool running right now. |
| [router](router/) | Sends cheap helper jobs (search, web fetch) to Haiku, and picks Sonnet or Opus for the main chat from how hard the task is. |

Neither mod changes a setting or writes files. The router makes one small classifier call per typed prompt (turn that off with `/router main off`); the tracker makes none. Each has an off switch.

## Install

```sh
claude plugin marketplace add alexmarushka3-glitch/claude-code-mods
claude plugin install tracker@claude-code-mods
claude plugin install router@claude-code-mods
```

Then run `/reload-plugins` (or start a new session) and turn the mods on when Claude Code asks.

## Tests

Each mod has its own tests:

```sh
claude plugin test tracker    # 43 tests
claude plugin test router     # 47 tests
claude plugin validate tracker
claude plugin validate router
```

## Layout

Each mod is a plugin folder: `.claude-plugin/plugin.json`, `hooks/hooks.json`, `hooks/register.tsx` (the mod itself), pure logic in its own files under `hooks/` so it can be tested without the app, and `*.test.ts` beside it.

## License

[MIT](LICENSE)
