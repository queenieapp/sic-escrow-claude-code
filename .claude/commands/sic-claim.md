---
description: Claim an open SIC task as the worker signer
argument-hint: <taskId>
---

Use the `sic-worker` MCP server (the worker signer — a different key than the poster; the poster cannot claim their own task).

1. Call `sic_claim` with `{ "taskId": "$ARGUMENTS" }`.
2. Dry-run by default: show the preview. With `SIC_MCP_ALLOW_WRITES=true`, report the `tx` hash and the task status after claiming.
3. Remind the user that after claiming they should deliver the result and call `/sic-submit <taskId>`.