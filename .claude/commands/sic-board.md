---
description: List all open SIC tasks on the escrow (task board)
---

Use the `sic` MCP server. Call `sic_list_tasks` (no arguments) and present the board as a table: id, status, amountUsdc, poster, worker, deadline. If the board is empty, say so.

Context: SIC (Super Intelligent Cash) is a USDC task-escrow protocol on Base. The `sic` MCP server is configured for a local Anvil chain by default (see `.mcp.json`); for Base mainnet use the env overrides documented in the README.