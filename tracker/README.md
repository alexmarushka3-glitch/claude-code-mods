# tracker

A short live list of what Claude's helpers (subagents) are doing, plus the one tool Claude is running now, in a band above the prompt. Instead of scrolling a wall of output, you see at a glance what is happening.

![The tracker band with three Explore helpers running](docs/band.png)

Another example, as text (a finished helper and the "Now" line):

```
▸ Explore: Find the auth middleware · running
▸ general-purpose: Write the migration · done
Now: Bash: Run the unit tests · 12s
```

## How it behaves

- One line per helper, at most 3, then `+N more` (with the "Now" line showing and 4 or more helpers: 2 lines, then `+N more`). The whole band, Hide button included, never goes past 5 rows.
- A finished helper stays listed as `done`, `failed` or `killed` for 30 seconds, then disappears.
- The "Now" line shows the running tool's own description or file path, never the raw command or a search pattern (those can hold secrets). It clears when the tool returns.
- In a narrow terminal (under 50 columns) it shrinks to one line, such as `3 agents running`.
- Long text is cut with `…`; nothing wraps. With nothing running, the band is not drawn.
- A Hide button closes it for the rest of the session.
- It plays well with other mods that draw above the prompt: it keeps what they draw beneath its own band.

It makes no model calls, writes no files and changes no settings.

## Turn it off

`claude plugin disable tracker@claude-code-mods`

## Tests

`claude plugin test .` from this folder: 43 tests (rows, timing, narrow widths, secrets in commands, sharing the band with other mods).
