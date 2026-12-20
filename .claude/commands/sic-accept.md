---
description: Accept a submitted SIC task and pay the worker — poster side
argument-hint: <taskId>
---

Use the `sic` MCP server (the poster signer).

1. Call `sic_accept` with `{ "taskId": "$ARGUMENTS" }`.
2. Dry-run by default: show the preview. With writes enabled, report the `tx` hash, the paid amount (escrowed amount minus the 50 bps fee to treasury), and the final task status (Accepted).
3. Optionally follow up with `sic_read_task` to show the settled task and the worker's address.