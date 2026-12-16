# claude-code-mods

Two small mods for [Claude Code](https://claude.com/claude-code), built test-first.

| Mod | What it does |
|---|---|
| [tracker](tracker/) | A live band above the prompt: what each helper (subagent) is doing, and the tool running right now. |
| [router](router/) | Matches the model to the job: read-only helper jobs (search, web fetch) go to Haiku, and the main chat runs on Sonnet or Opus depending on how hard the task is. That saves on easy work and can cost more on hard work. |

Neither mod changes a setting or writes files. The router sends the first 2,000 characters of each new typed prompt to a small classifier model (short follow-ups like "ok" skip it; turn it off with `/router main off`); the tracker makes no model calls. Each has an off switch.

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

The tests run from a fresh clone. Type checking with `tsc` also needs the type files Claude Code writes into each mod's `.claude-plugin/types/` the first time it loads the mod, so install and load the mod once before running `tsc`.

## Layout

Each mod is a plugin folder: `.claude-plugin/plugin.json`, `hooks/hooks.json`, `hooks/register.tsx` (the mod itself), pure logic in its own files under `hooks/` so it can be tested without the app, and `*.test.ts` beside it.

## License

[MIT](LICENSE)
