import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

test("OpenAI image generation succeeds through the traced SDK path", async (t) => {
  let requestBody;
  const mockProvider = createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      assert.equal(request.method, "POST");
      assert.equal(request.url, "/v1/images/generations");
      requestBody = JSON.parse(Buffer.concat(chunks).toString());
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          created: 1_750_000_000,
          data: [{ b64_json: Buffer.from("mock-image").toString("base64") }],
        })
      );
    });
  });

  await new Promise((resolve) => {
    mockProvider.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => {
    mockProvider.close();
  });

  const address = mockProvider.address();
  assert(address && typeof address === "object");
  process.env.OPENAI_API_KEY = "test-key";
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${address.port}/v1`;

  const { OpenAIService } = await import("../dist/services/openai.js");
  const images = await OpenAIService.generateIcon({
    prompt: "private test prompt",
    model: "gpt-1",
  });

  assert.equal(requestBody.model, "gpt-image-1");
  assert.deepEqual(images, [Buffer.from("mock-image").toString("base64")]);
});
