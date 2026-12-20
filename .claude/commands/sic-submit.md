---
description: Submit a result for a claimed SIC task — worker side
argument-hint: <taskId> [result text]
---

Use the `sic-worker` MCP server (the worker signer that claimed the task).

1. Parse arguments: first token = taskId, the rest = result text. If no result text is given, ask the user what to submit (the contract stores keccak256 of the UTF-8 text).
2. Call `sic_submit` with `{ "taskId": "<id>", "result": "<text>" }`.
3. Dry-run by default: show the preview. With writes enabled, report the `tx` hash and status (should become Submitted).
4. Remind the user the poster must now `/sic-accept <taskId>` (or anyone can `/sic-finalize` after the review window).