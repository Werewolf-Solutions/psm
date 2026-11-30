import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { detectRunbook } from "../runbook.ts";
import { getProc, start, stop } from "./procs.ts";
import { portOpen, startUnits, stopUnits, unitKind, type UnitDeps } from "./units.ts";

test("a static site unit serves HTML and assets, confines file access, and releases its port", { timeout: 10_000 }, async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "psm-static-"));
  const root = path.join(temp, "site");
  fs.mkdirSync(root);
  const html = '<script src="roadmap.js"></script>';
  fs.writeFileSync(path.join(root, "index.html"), html);
  fs.writeFileSync(path.join(root, "roadmap.js"), 'document.body.textContent = "Roadmap";');
  fs.writeFileSync(path.join(temp, "private.txt"), "outside site");
  fs.writeFileSync(path.join(root, ".env"), "private");
  fs.symlinkSync("../private.txt", path.join(root, "outside.txt"));
  fs.symlinkSync(".env", path.join(root, "inside.txt"));

  const name = path.basename(temp);
  const kind = unitKind("static-site");
  const targets = [{ project: name, unit: "static-site" }];
  t.after(async () => {
    const child = getProc(name, kind)?.child;
    if (child && stop(name, kind)) await once(child, "exit");
    fs.rmSync(temp, { recursive: true, force: true });
  });

  const deps: UnitDeps = {
    project: () => ({ name, path: root }),
    projects: () => [name],
    runbook: () => detectRunbook(root),
    start,
    stop,
    status: (name, kind) => {
      const proc = getProc(name, kind);
      return proc ? { status: proc.status, port: proc.detectedPort } : null;
    },
    portOpen,
    sleep,
    readyTimeoutMs: 3_000,
  };
  const [result] = await startUnits(deps, targets);
  assert.equal(result.outcome, "started");
  assert.ok(result.port);
  assert.equal((await startUnits(deps, targets))[0].port, result.port);
  const url = `http://127.0.0.1:${result.port}`;
  const page = await fetch(url);
  assert.match(page.headers.get("content-type") ?? "", /^text\/html/);
  assert.equal(await page.text(), html);
  const script = await fetch(url + "/roadmap.js?v=1");
  assert.match(script.headers.get("content-type") ?? "", /^text\/javascript/);
  assert.match(await script.text(), /Roadmap/);
  const head = await fetch(url, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  for (const pathname of ["/outside.txt", "/inside.txt", "/.env", "/..%2fprivate.txt"]) {
    assert.equal((await fetch(url + pathname)).status, 403, pathname);
  }
  assert.equal((await fetch(url + "/%")).status, 400);
  assert.equal((await fetch(url + "/missing")).status, 404);

  const exited = once(getProc(name, kind)!.child!, "exit");
  assert.equal(stopUnits(deps, targets, targets)[0].stopped, true);
  await exited;
  assert.equal(await portOpen(result.port), false);
});
