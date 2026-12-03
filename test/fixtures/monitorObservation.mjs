import assert from "node:assert/strict";
import { createTestRenderer } from "@opentui/core/testing";
import { mountOpenTuiMonitor } from "../../dist/tui/openTuiMonitor.js";

const observed = [];
const setup = await createTestRenderer({ width: 100, height: 30, consoleMode: "disabled", backgroundColor: "transparent" });
const mounted = mountOpenTuiMonitor(setup.renderer, {
  fetchSessions: async () => ({ sessions: [] }),
  fetchSystem: async visible => { observed.push(visible); return undefined; },
  openWebDashboard: async () => {}, renderMs: 500, pollMs: 60_000, backgroundPollMs: 60_000,
  animate: false, port: 62507, apiHost: "fixture", stateDir: "fixture-only",
});
try {
  await setup.waitFor(() => observed.length === 1);
  assert.equal(observed[0], true);
  setup.renderer.emit("blur");
  setup.mockInput.pressKey("r");
  await setup.waitFor(() => observed.length === 2);
  assert.equal(observed[1], false);
  setup.renderer.emit("focus");
  await setup.waitFor(() => observed.length === 3);
  assert.equal(observed[2], true);
} finally {
  setup.mockInput.pressKey("q");
  await mounted;
  setup.renderer.destroy();
}
console.log(JSON.stringify({ observed }));
