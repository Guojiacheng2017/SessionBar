import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";

async function until(read) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try { const value = await read(); if (value !== undefined) return value; } catch {}
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  throw new Error("System observation did not settle");
}

test("background cache reads never renew or clear another viewer's foreground sampling", async t => {
  const home = mkdtempSync(join(tmpdir(), "sessionbar-system-observation-"));
  const child = spawn(process.execPath, ["dist/server/server.js"], {
    cwd: new URL("..", import.meta.url), stdio: "ignore",
    env: { ...process.env, SESSIONBAR_HOME: home, SESSIONBAR_PORT: "", PORT: "", SESSIONBAR_HOST: "127.0.0.1",
      SESSIONBAR_SYSTEM_SAMPLE_MS: "100", SESSIONBAR_PROVIDER_POLL: "0", SESSIONBAR_CCSWITCH: "0" },
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      await new Promise(resolve => {
        const timer = setTimeout(() => child.kill("SIGKILL"), 1000);
        child.once("close", () => { clearTimeout(timer); resolve(); });
        child.kill("SIGTERM");
      });
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  });
  const port = await until(async () => existsSync(join(home, "port")) ? Number(readFileSync(join(home, "port"), "utf8")) : undefined);
  const read = async observed => {
    const response = await fetch(`http://127.0.0.1:${port}/system/live?observed=${observed ? "1" : "0"}`);
    assert.equal(response.ok, true);
    return (await response.json()).system;
  };
  const initial = await until(async () => (await read(false)) ?? undefined);
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal((await read(false))?.sampled_at, initial.sampled_at);
  await read(true);
  const foreground = await until(async () => {
    const sample = await read(false);
    return sample && sample.sampled_at > initial.sampled_at ? sample : undefined;
  });
  const next = await until(async () => {
    const sample = await read(false);
    return sample && sample.sampled_at > foreground.sampled_at ? sample : undefined;
  });
  assert.ok(next.sampled_at > foreground.sampled_at);
});

test("hidden WebUI reads explicitly opt out of foreground sampling", () => {
  const source = readFileSync(new URL("../src/web/app.ts", import.meta.url), "utf8");
  assert.match(source, /fetch\(document\.hidden \? "\/system\/live\?observed=0" : "\/system\/live"/);
});

test("native TUI forwards focus changes on system reads", async () => {
  const result = await promisify(execFile)("bun", [fileURLToPath(new URL("./fixtures/monitorObservation.mjs", import.meta.url))], {
    cwd: fileURLToPath(new URL("../", import.meta.url)), env: process.env, timeout: 10_000, maxBuffer: 100_000,
  });
  assert.deepEqual(JSON.parse(result.stdout), { observed: [true, false, true] });
});
