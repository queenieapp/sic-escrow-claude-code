---
description: Quote the SIC protocol fee and worker net for an amount of USDC
argument-hint: [amount in USDC, e.g. 2]
---

Use the `sic` MCP server. Call `sic_quote` with `{ "amountUsdc": "$ARGUMENTS" }` (default to "1" if no argument was given).

Report: the gross amount, the 50 bps protocol fee (feeUsdc), and the worker net (workerNetUsdc), plus whether the amount is within the per-task cap and the configured spend limit.