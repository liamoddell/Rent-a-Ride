import { SpanStatusCode, metrics, trace } from "@opentelemetry/api";

export const tracer = trace.getTracer("rent-a-ride-api");

export const errorType = (error) =>
  error instanceof Error ? error.name : "_OTHER";

export const withSpan = (name, description, fn) =>
  tracer.startActiveSpan(name, async (span) => {
    try {
      return await fn(span);
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR, message: description });
      span.setAttribute("error.type", errorType(error));
      throw error;
    } finally {
      span.end();
    }
  });

const meter = metrics.getMeter("rent-a-ride-api");

export const bookingsCounter = meter.createCounter("app.bookings", {
  description: "Number of car booking attempts",
  unit: "{booking}",
});

export const paymentOrdersCounter = meter.createCounter("app.payment.orders", {
  description: "Number of Razorpay payment order attempts",
  unit: "{order}",
});

export const bookingValueHistogram = meter.createHistogram("app.booking.value", {
  description: "Value of successful car bookings",
  unit: "{INR}",
});
