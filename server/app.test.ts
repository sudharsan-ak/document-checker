// Calls the real API on a random port, without the AI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { analyze } from "./analyze.ts";
import { createApp } from "./app.ts";

test("API: result for a sample, clear errors for bad files", async () => {
  const server = createApp((data) => analyze(data, { apiKey: "" })).listen(0);
  const url = `http://localhost:${(server.address() as AddressInfo).port}/api/analyze`;
  const post = async (body: Uint8Array) => {
    const response = await fetch(url, { method: "POST", body: new Uint8Array(body) });
    return { status: response.status, json: await response.json() };
  };

  try {
    const sample = await post(await readFile(new URL("../samples/low-coverage.pdf", import.meta.url)));
    assert.equal(sample.json.source, "saved");
    assert.equal(sample.json.facts.liability.value, 50_000);

    assert.deepEqual((await post(Buffer.from("hello"))).json.code, "not_pdf");
    assert.equal((await post(new Uint8Array(0))).json.code, "not_pdf");
    const big = await post(new Uint8Array(11 * 1024 * 1024));
    assert.equal(big.status, 413);
    assert.equal(big.json.code, "too_large");
  } finally {
    server.close();
  }
});
