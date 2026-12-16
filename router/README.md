# router

Cuts cost on routine work by matching the model to the job.

## What it does

**Helpers on a cheaper model.** When Claude starts one of its own built-in helpers for read-only work (`Explore`, `web-fetch`, `claude-code-guide`), the router runs it on Haiku. It only ever moves a helper to a strictly cheaper model than the one in charge, and it stays out when:

- the caller picked a model on purpose,
- the helper is a fork (forks always inherit),
- it is a resumed run, a teammate or a workflow agent,
- it is a plugin's agent that only happens to share a built-in name,
- the parent model's price tier is unknown.

**The main chat on Sonnet or Opus.** For each prompt you type, a small classifier labels the task `simple`, `normal` or `hard`:

| Task | Model |
|---|---|
| simple: a quick question, chat, explanation or tiny edit | Sonnet |
| normal: coding, debugging, research or writing over several steps | Opus |
| hard: stubborn bug, architecture, large change, security | Opus, high effort |

Short follow-ups such as "yes", "ok" or "keep going" keep the last label without asking the classifier. It never touches a model you chose that is not Sonnet or Opus, never moves a long-context (`[1m]`) session down, and once a chat is large (100k tokens) and has run on Opus, it does not drop back to Sonnet, because rereading a big chat on a new model costs more than it saves.

Every switch shows a short toast, so you always see what happened. The router never changes a setting: it only sets the model on the request.

## Commands

```
/router status      what it decided recently, and why
/router off | on    turn all routing off or on
/router main off    keep the main chat on your own model; helpers are still routed
/router main on
```

## Tests

`claude plugin test .` from this folder: 47 tests (the route rules, the main-model rules, the hook and the command).
