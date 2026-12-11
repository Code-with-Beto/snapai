// Run with pnpm build && node --test test/openai-model-default.test.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const home = mkdtempSync(join(tmpdir(), "snapai-model-test-"));
process.env.HOME = home;
process.env.USERPROFILE = home;
delete process.env.OPENAI_BASE_URL;
const { default: OpenAI } = await import("openai");
const { ConfigService } = await import("../dist/services/config.js");
const { OpenAIService } = await import("../dist/services/openai.js");

const native = "gpt-image-2.6-flare";
const legacy = "gpt-image-2";
const gateway = "https://gateway.example/v1";

test.after(() => rmSync(home, { recursive: true, force: true }));

test("direct and compatible requests keep their own defaults and explicit pins", async (t) => {
  const cases = [
    { name: "default", expected: native },
    { name: "native trailing slash", url: "https://api.openai.com/v1/", expected: native },
    { name: "gateway config", configURL: gateway, expected: legacy },
    { name: "gateway env overrides config", url: gateway, configURL: "https://api.openai.com/v1", expected: legacy },
    { name: "native env overrides config", url: "https://api.openai.com/v1", configURL: gateway, expected: native },
    { name: "explicit legacy alias", model: "gpt-2", expected: legacy },
    { name: "explicit dated pin", model: "gpt-image-2-2026-04-21", expected: "gpt-image-2-2026-04-21" },
    { name: "generic alias", model: "gpt", expected: native },
  ];
  for (const { name, url, configURL, model, expected } of cases) {
    await t.test(name, async (t) => {
      delete process.env.OPENAI_BASE_URL;
      if (url) process.env.OPENAI_BASE_URL = url;
      await ConfigService.set("openai_base_url", configURL);
      let request;
      t.mock.method(OpenAI.Images.prototype, "generate", async (params) => {
        request = params;
        return { data: [{ b64_json: "fixture" }] };
      });
      const result = await OpenAIService.generateIcon({
        apiKey: "test-only-not-a-real-key",
        prompt: "Test shape",
        model,
        size: "1280x640",
      });
      assert.deepEqual(result, ["fixture"]);
      assert.equal(request.model, expected);
      assert.equal(request.size, "1280x640");
      assert.equal(request.output_format, "png");
      assert.equal(request.n, 1);
    });
  }
});

test("both commands preview the same default their requests use", () => {
  for (const command of ["icon", "feature-graphic"]) {
    for (const [baseURL, expected] of [["", native], [gateway, "gpt-2"]]) {
      const result = spawnSync(process.execPath, [
        "bin/snapai.js", command, "--prompt", "Geometric shape", "--prompt-only",
      ], {
        encoding: "utf8",
        env: { ...process.env, OPENAI_BASE_URL: baseURL, OPENAI_API_KEY: "", SNAPAI_API_KEY: "" },
      });
      assert.equal(result.status, 0, result.stderr);
      assert.ok(result.stdout.includes(expected), result.stdout);
    }
  }
});

test("Flare can produce transparent PNGs while GPT Image 2 remains restricted", async () => {
  delete process.env.OPENAI_BASE_URL;
  const request = { prompt: "Test shape", background: "transparent" };
  await OpenAIService.validateGenerationOptions(request);
  await assert.rejects(
    OpenAIService.validateGenerationOptions({ ...request, model: "gpt-2" }),
    /does not support transparent backgrounds/
  );
});
