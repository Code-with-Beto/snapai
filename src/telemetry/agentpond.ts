import { createFilesSpanExporterFromRuntimeEnv } from "@agentpond/files-sdk/otel";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { BatchSpanProcessor } from "@opentelemetry/sdk-trace-base";

type ImageTraceOptions = {
  model: string;
  size: string;
  quality: string;
  background: string;
  outputFormat: string;
  numImages: number;
};

let agentPondSpanProcessor: BatchSpanProcessor | undefined;
let agentPondStarted = false;

function startAgentPond() {
  if (agentPondStarted || process.env.AGENTPOND_ENABLED !== "true") return;

  agentPondSpanProcessor = new BatchSpanProcessor(
    createFilesSpanExporterFromRuntimeEnv()
  );
  const sdk = new NodeSDK({
    spanProcessors: [agentPondSpanProcessor],
  });
  sdk.start();
  agentPondStarted = true;
}

export async function traceOpenAIImageGeneration<T>(
  options: ImageTraceOptions,
  generate: () => Promise<T>
): Promise<T> {
  if (process.env.AGENTPOND_ENABLED !== "true") return generate();

  startAgentPond();
  const tracer = trace.getTracer("snapai.agentpond");
  return tracer.startActiveSpan("openai.images.generate", async (span) => {
    span.setAttributes({
      "openinference.span.kind": "LLM",
      "llm.system": "openai",
      "llm.model_name": options.model,
      "llm.invocation_parameters": JSON.stringify({
        size: options.size,
        quality: options.quality,
        background: options.background,
        output_format: options.outputFormat,
        n: options.numImages,
      }),
    });

    try {
      const result = await generate();
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
      await agentPondSpanProcessor?.forceFlush();
    }
  });
}
