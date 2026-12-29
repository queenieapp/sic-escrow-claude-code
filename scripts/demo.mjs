#!/usr/bin/env node
// SIC two-agent demo — one documented command:
//
//   node scripts/demo.mjs
//
// Against a local Anvil (mock USDC + DeployLocal flow from siccfo/sic-escrow):
//   agent A (poster) quotes and posts a 1 USDC task
//   agent B (worker) claims it, submits a result
//   agent A (poster) accepts -> worker is paid (amount minus 50 bps fee)
//
// Each "agent" is an independent MCP client session over stdio talking to
// `sic-escrow-mcp` (npm package, or the SDK checkout when present) with its
// own signer key. Writes are enabled ONLY inside these spawned servers
// (SIC_MCP_ALLOW_WRITES=true); the shipped .mcp.json stays dry-run by default.
//
// Env overrides:
//   SIC_DEMO_RPC      default http://127.0.0.1:18545
//   SIC_DEMO_REPO     sic-escrow checkout (for deploy); auto-detected otherwise
//   SIC_DEMO_SDK      sdk dir inside the checkout; auto-detected otherwise
//   SIC_DEMO_FORGE    forge binary; defaults to `forge` on PATH
//   SIC_DEMO_MCP      "auto" (default) | "npx" | "sdk" | "local"
//                     "local" = node_modules/sic-escrow-mcp installed from this repo's package.json

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const RPC = process.env.SIC_DEMO_RPC || "http://127.0.0.1:18545";

// Public anvil default accounts (not secret, hold no value outside this chain).
const DEPLOYER_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"; // anvil #0, pays gas
const POSTER_KEY = "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6"; // anvil #3, funded by DeployLocal
const WORKER_KEY = "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a"; // anvil #4
const POSTER_ADDR = "0x90F79bf6EB2c4f870365E785982E1f101E93b906";
const WORKER_ADDR = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65";

// Deterministic DeployLocal addresses (deployer = anvil #0, nonces 0 and 1).
let ESCROW = process.env.SIC_DEMO_ESCROW || "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512";
let USDC = process.env.SIC_DEMO_USDC || "0x5FbDB2315678afecb367f032d93F642f64180aa3";

const TASK_USDC = "1";
const TASK_TTL_SECONDS = "3600";
const SPEC =
  "sic-escrow-claude-code demo: write back any short text as the result. " +
  "Poster and worker are two Claude Code MCP sessions.";

let step = 0;
const log = (msg) => console.log(`[sic-demo ${String(++step).padStart(2, "0")}] ${msg}`);
const ok = (msg) => console.log(`           ${msg}`);
const die = (msg) => {
  console.error(`\n[sic-demo FAILED] ${msg}`);
  process.exit(1);
};

// ---------- raw JSON-RPC to anvil ----------
let rpcId = 0;
const rpcPending = new Map();
async function rpc(method, params = []) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params });
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
  if (!res.ok) throw new Error(`RPC ${method} -> HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`RPC ${method} -> ${json.error.message}`);
  return json.result;
}

// ---------- MCP stdio client ----------
function startMcpAgent(name, privateKey) {
  const mode = process.env.SIC_DEMO_MCP || "auto";
  const sdkDir =
    process.env.SIC_DEMO_SDK ||
    [join(ROOT, "sic-escrow", "sdk"), join(ROOT, "..", "sic-escrow", "sdk"), join(ROOT, "..", "..", "sic-escrow", "sdk")]
      .find((d) => existsSync(join(d, "package.json")));
  const localBin = join(ROOT, "node_modules", "sic-escrow-mcp", "dist", "mcp.js");
  const useLocal = mode === "local" || (mode === "auto" && !sdkDir && existsSync(localBin));
  let cmd, args, cwd;
  if (mode === "local" && !existsSync(localBin)) {
    die(`SIC_DEMO_MCP=local but node_modules/sic-escrow-mcp not found (run npm install first)`);
  } else if (useLocal) {
    cmd = process.execPath;
    args = [localBin];
    ok(`agent "${name}" MCP via local node_modules/sic-escrow-mcp@0.1.1 (zod override applied)`);
  } else if (mode === "sdk" || (mode === "auto" && sdkDir)) {
    const dist = join(sdkDir, "dist", "mcp.js");
    const tsx = join(sdkDir, "node_modules", "tsx", "dist", "cli.mjs");
    if (mode === "sdk" && !existsSync(dist) && !existsSync(tsx)) {
      die(`SIC_DEMO_SDK=${sdkDir} has neither dist/mcp.js nor node_modules/tsx`);
    }
    if (existsSync(dist)) {
      cmd = process.execPath;
      args = [dist];
    } else {
      cmd = process.execPath;
      args = [tsx, "src/mcp.ts"];
      cwd = sdkDir;
    }
    ok(`agent "${name}" MCP via SDK at ${sdkDir}`);
  } else {
    cmd = process.platform === "win32" ? "npx.cmd" : "npx";
    args = ["-y", "sic-escrow-mcp@0.1.1"];
    ok(`agent "${name}" MCP via npx sic-escrow-mcp@0.1.1`);
  }
  const env = {
    ...process.env,
    SIC_RPC_URL: RPC,
    SIC_ESCROW_ADDRESS: ESCROW,
    SIC_USDC_ADDRESS: USDC,
    SIC_PRIVATE_KEY: privateKey,
    SIC_MCP_ALLOW_WRITES: "true",
    SIC_MCP_MAX_TASK_USDC: "5",
  };
  const cmdline = [cmd, ...args].map((s) => (/[\s"]/.test(s) && process.platform === "win32" ? `"${s}"` : s)).join(" ");
  const child = spawn(cmdline, { cwd, env, shell: true, stdio: ["pipe", "pipe", "pipe"] });
  let buf = "";
  let nextId = 0;
  const pending = new Map();
  child.stdout.on("data", (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let m;
      try {
        m = JSON.parse(line);
      } catch {
        continue;
      }
      if (m.id !== undefined && pending.has(m.id)) {
        const { resolve: res, reject } = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) reject(new Error(`${name}: ${m.error.message}`));
        else res(m.result);
      }
    }
  });
  child.stderr.on("data", () => {}); // server logs; keep demo output clean

  const send = (obj) => child.stdin.write(JSON.stringify(obj) + "\n");
  const ready = new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(`${name}: MCP handshake timeout`)), 180000);
    pending.set(-1, {
      resolve: (r) => {
        clearTimeout(t);
        send({ jsonrpc: "2.0", method: "notifications/initialized" });
        res(r);
      },
      reject: (e) => {
        clearTimeout(t);
        rej(e);
      },
    });
    send({
      jsonrpc: "2.0",
      id: -1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: `sic-demo-${name}`, version: "1.0.0" } },
    });
  });

  async function call(tool, args = {}) {
    const id = ++nextId;
    const p = new Promise((res, rej) => {
      const t = setTimeout(() => {
        if (pending.delete(id)) rej(new Error(`${name}: ${tool} timed out`));
      }, 180000);
      pending.set(id, {
        resolve: (v) => { clearTimeout(t); res(v); },
        reject: (e) => { clearTimeout(t); rej(e); },
      });
    });
    send({ jsonrpc: "2.0", id, method: "tools/call", params: { name: tool, arguments: args } });
    const result = await p;
    // MCP tool result: content[0].text holds the JSON payload the server built.
    const text = result?.content?.[0]?.text;
    if (result?.isError) throw new Error(`${name}.${tool} -> ${text}`);
    try {
      return text ? JSON.parse(text) : result;
    } catch {
      return text ?? result;
    }
  }
  const kill = () => {
    try { child.kill(); } catch {}
  };
  return { name, ready, call, kill };
}

function show(label, obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  ok(`${label}: ${s.length > 400 ? s.slice(0, 400) + "…" : s}`);
}

async function balanceOf(who) {
  const data = "0x70a08231" + who.slice(2).toLowerCase().padStart(64, "0");
  const hex = await rpc("eth_call", [{ to: USDC, data }, "latest"]);
  return BigInt(hex);
}

// ---------- main ----------
async function main() {
  log(`RPC preflight: ${RPC}`);
  const chainId = await rpc("eth_chainId").catch(() => null);
  if (chainId !== "0x7a69") {
    die(
      `chain id is ${chainId ?? "unreachable"} (want 0x7a69 = 31337).\n` +
        `         Start anvil first:  anvil --host 127.0.0.1 --port 18545 --chain-id 31337`,
    );
  }
  ok(`connected, chainId ${chainId} (anvil)`);

  let code = await rpc("eth_getCode", [ESCROW, "latest"]);
  if (code === "0x") {
    log("escrow not deployed on this chain — running DeployLocal");
    const repo =
      process.env.SIC_DEMO_REPO ||
      [join(ROOT, "sic-escrow"), join(ROOT, "..", "sic-escrow"), join(ROOT, "..", "..", "sic-escrow")].find((d) =>
        existsSync(join(d, "script", "DeployLocal.s.sol")),
      );
    const forge = process.env.SIC_DEMO_FORGE || "forge";
    if (!repo) {
      die(
        `no sic-escrow checkout found.\n` +
          `         git clone https://github.com/siccfo/sic-escrow  (then set SIC_DEMO_REPO / SIC_DEMO_FORGE if needed)`,
      );
    }
    const out = await new Promise((res, rej) => {
      const c = spawn(forge, ["script", "script/DeployLocal.s.sol:DeployLocal", "--rpc-url", RPC, "--broadcast"], {
        cwd: repo,
        env: { ...process.env, PRIVATE_KEY: DEPLOYER_KEY },
        shell: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let o = "", e = "";
      c.stdout.on("data", (d) => (o += d));
      c.stderr.on("data", (d) => (e += d));
      c.on("close", (code) => (code === 0 ? res(o) : rej(new Error(`forge script failed (${code}):\n${e.slice(-800)}`))));
      setTimeout(() => rej(new Error("forge script timed out")), 300000);
    });
    const mUsdc = out.match(/\bUSDC\s+(0x[0-9a-fA-F]{40})\s*$/m);
    const mEscrow = out.match(/\bESCROW\s+(0x[0-9a-fA-F]{40})\s*$/m);
    if (mUsdc) USDC = mUsdc[1];
    if (mEscrow) ESCROW = mEscrow[1];
    code = await rpc("eth_getCode", [ESCROW, "latest"]);
    if (code === "0x") die(`deploy finished but no code at escrow ${ESCROW}`);
    ok(`deployed: USDC=${USDC} ESCROW=${ESCROW}`);
  } else {
    log(`escrow already deployed at ${ESCROW}`);
  }

  // Baselines
  const posterBefore = await balanceOf(POSTER_ADDR);
  const workerBefore = await balanceOf(WORKER_ADDR);
  ok(`poster USDC balance ${posterBefore} base units, worker ${workerBefore}`);

  const poster = startMcpAgent("poster", POSTER_KEY);
  const worker = startMcpAgent("worker", WORKER_KEY);
  await Promise.all([poster.ready, worker.ready]);
  ok("both MCP agents handshook (initialize -> notifications/initialized)");

  try {
    log("poster: sic_config");
    const cfg = await poster.call("sic_config");
    show("config", cfg);

    log(`poster: sic_quote ${TASK_USDC} USDC`);
    const quote = await poster.call("sic_quote", { amountUsdc: TASK_USDC });
    show("quote", quote);

    log(`poster: sic_post_task ${TASK_USDC} USDC, ${TASK_TTL_SECONDS}s deadline`);
    const posted = await poster.call("sic_post_task", { amountUsdc: TASK_USDC, inSeconds: TASK_TTL_SECONDS, spec: SPEC });
    show("posted", posted);
    const taskId = String(posted.taskId);
    if (!taskId || taskId === "undefined") die("post_task returned no taskId");

    log("worker: sic_list_tasks (sees the new open task)");
    const list = await worker.call("sic_list_tasks");
    const mine = Array.isArray(list) ? list.find((t) => t.id === taskId) : null;
    show("board", list);
    if (!mine) die(`task ${taskId} not on the board`);

    log(`worker: sic_claim task ${taskId}`);
    const claimed = await worker.call("sic_claim", { taskId });
    show("claimed", claimed);

    log(`worker: sic_submit task ${taskId}`);
    const submitted = await worker.call("sic_submit", { taskId, result: "hello from the worker agent" });
    show("submitted", submitted);

    log(`poster: sic_accept task ${taskId}`);
    const accepted = await poster.call("sic_accept", { taskId });
    show("accepted", accepted);

    log(`poster: sic_read_task ${taskId} (final state)`);
    const task = await poster.call("sic_read_task", { taskId });
    show("task", task);
    if (task.statusName !== "Accepted") die(`expected status Accepted, got ${task.statusName ?? task.status}`);

    log("settlement check (USDC balances)");
    const posterAfter = await balanceOf(POSTER_ADDR);
    const workerAfter = await balanceOf(WORKER_ADDR);
    const dPoster = posterBefore - posterAfter;
    const dWorker = workerAfter - workerBefore;
    ok(`poster paid out ${dPoster} base units, worker received ${dWorker} base units`);
    if (dWorker <= 0n) die("worker balance did not increase");
    if (dWorker > dPoster) die("worker received more than poster paid (unexpected)");

    console.log(`\n[sic-demo PASSED] task ${taskId}: post -> claim -> submit -> accept, fee ${dPoster - dWorker} base units.`);
    console.log(`[sic-demo] tx: post=${posted.tx} claim=${claimed.tx} submit=${submitted.tx} accept=${accepted.tx}`);
  } finally {
    poster.kill();
    worker.kill();
  }
}

main().catch((e) => {
  console.error(`\n[sic-demo FAILED] ${e.message}`);
  process.exit(1);
});