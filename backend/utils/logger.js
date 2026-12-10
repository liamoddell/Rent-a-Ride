import pino from "pino";

export const scrubEmails = (value) =>
  typeof value === "string"
    ? value.replace(/[^\s@"'{}:,]+@[^\s@"'{}:,]+/g, "[redacted]")
    : value;

export const logger = pino({
  serializers: {
    err: (error) => ({
      type: error?.name,
      code: error?.code,
      message: scrubEmails(error?.message),
      stack: scrubEmails(error?.stack),
    }),
  },
});
