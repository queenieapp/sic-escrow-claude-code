// 直测 SIC MCP server(stdio JSON-RPC): initialize -> tools/list
import { spawn } from "node:child_process";

const cfg = JSON.parse(await (await import("node:fs/promises")).readFile(
  new URL("./mcp-anvil-readonly.json", import.meta.url), "utf8"));
const s = cfg.mcpServers.sic;
const child = spawn(s.command, s.args, { cwd: s.cwd, env: { ...process.env, ...s.env }, shell: true, stdio: ["pipe", "pipe", "pipe"] });

let buf = "";
const timers = [];
child.stdout.on("data", (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    try { console.log("<=", line.slice(0, 300)); } catch {}
    handle(line);
  }
});
child.stderr.on("data", (d) => console.error("[stderr]", d.toString().slice(0, 300)));

let phase = 0;
function send(obj) { child.stdin.write(JSON.stringify(obj) + "\n"); }
function handle(line) {
  let m; try { m = JSON.parse(line); } catch { return; }
  if (phase === 0 && m.id === 1) {
    phase = 1;
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  } else if (phase === 1 && m.id === 2) {
    const tools = (m.result?.tools || []).map(t => t.name);
    console.log("TOOLS:", tools.join(", "));
    phase = 2;
    send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "sic_list_tasks", arguments: {} } });
  } else if (phase === 2 && m.id === 3) {
    console.log("LIST_TASKS:", JSON.stringify(m.result || m.error).slice(0, 400));
    child.kill(); process.exit(0);
  }
}
send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "probe", version: "0.0.1" } } });
timers.push(setTimeout(() => { console.log("TIMEOUT — no full handshake"); child.kill(); process.exit(1); }, 60000));