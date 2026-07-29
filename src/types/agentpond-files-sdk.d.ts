declare module "@agentpond/files-sdk/otel" {
  import type { SpanExporter } from "@opentelemetry/sdk-trace-base";

  export function createFilesSpanExporterFromRuntimeEnv(): SpanExporter;
}
