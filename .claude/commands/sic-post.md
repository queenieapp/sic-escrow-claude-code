---
description: Post (lock) a new SIC task with USDC — poster side
argument-hint: <amount USDC> <task spec text>
---

Use the `sic` MCP server (the poster signer).

1. Parse the arguments: leading number = amount in USDC, the rest = task spec text. If parsing is ambiguous, ask before posting.
2. Call `sic_post_task` with `{ "amountUsdc": "<amount>", "inSeconds": "3600", "spec": "<task text>" }` unless the user gave a different deadline.
3. The server is dry-run by default (`SIC_MCP_ALLOW_WRITES=false` in `.mcp.json`): show the dry-run preview (would-call, fee, worker net) and tell the user to set `SIC_MCP_ALLOW_WRITES=true` (or restart with writes enabled) to actually lock the funds.
4. When writes are enabled, report the returned `taskId`, `tx` hash, and amount.