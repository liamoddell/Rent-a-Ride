import "dotenv/config";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";

register("@opentelemetry/instrumentation/hook.mjs", import.meta.url);

const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
);
const resourceAttributes = process.env.OTEL_RESOURCE_ATTRIBUTES || "";
if (!resourceAttributes.includes("service.version=")) {
  process.env.OTEL_RESOURCE_ATTRIBUTES = [resourceAttributes, `service.version=${version}`]
    .filter(Boolean)
    .join(",");
}

const sdk = new NodeSDK({
  instrumentations: [
    getNodeAutoInstrumentations({
      "@opentelemetry/instrumentation-fs": { enabled: false },
      "@opentelemetry/instrumentation-dns": { enabled: false },
      "@opentelemetry/instrumentation-net": { enabled: false },
    }),
  ],
});

sdk.start();

const shutdown = (signal) => {
  sdk
    .shutdown()
    .catch(() => {})
    .finally(() => process.exit(signal === "SIGINT" ? 130 : 143));
};

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
