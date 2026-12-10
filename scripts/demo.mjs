import "dotenv/config";
import { spawn, spawnSync } from "node:child_process";
import net from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import mongoose from "mongoose";
import Vehicle from "../backend/models/vehicleModel.js";
import { DEMO_PASSWORD, DEMO_USER_EMAIL, seedDemo } from "./seed-demo.mjs";

const API = "http://localhost:3000";
const ITERATIONS = 5;
const DAY = 24 * 60 * 60 * 1000;

const run = (cmd, args) => {
  const result = spawnSync(cmd, args, { stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed`);
  }
};

const mongoHealth = () => {
  const id = spawnSync("docker", ["compose", "ps", "-q", "mongo"], { encoding: "utf8" }).stdout.trim();
  if (!id) return "missing";
  return spawnSync("docker", ["inspect", "-f", "{{.State.Health.Status}}", id], { encoding: "utf8" }).stdout.trim();
};

const mongoPing = async () => {
  try {
    const connection = await mongoose
      .createConnection(process.env.mongo_uri, { serverSelectionTimeoutMS: 2000 })
      .asPromise();
    await connection.close();
    return true;
  } catch {
    return false;
  }
};

const waitForMongo = async () => {
  for (let i = 0; i < 45; i++) {
    if (mongoHealth() === "healthy") return "healthy";
    if (await mongoPing()) return "reachable";
    await sleep(2000);
  }
  throw new Error("MongoDB did not become ready");
};

const waitForPort = async (port) => {
  for (let i = 0; i < 60; i++) {
    const open = await new Promise((resolve) => {
      const socket = net.connect(port, "127.0.0.1");
      socket.once("connect", () => socket.end(() => resolve(true)));
      socket.once("error", () => resolve(false));
    });
    if (open) return;
    await sleep(500);
  }
  throw new Error(`port ${port} did not open`);
};

const call = async (path, { headers = {}, body, timeout = 15000 } = {}) => {
  try {
    const res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (error) {
    return { ok: false, status: error.name === "TimeoutError" ? "timeout" : "error", data: null };
  }
};

console.log("Starting MongoDB (docker compose up -d mongo)");
run("docker", ["compose", "up", "-d", "mongo"]);
console.log(`MongoDB is ${await waitForMongo()}`);

await mongoose.connect(process.env.mongo_uri);
const ids = await seedDemo();
const vehicle = await Vehicle.findById(ids.vehicleId).lean();
await mongoose.disconnect();
console.log(`Seeded demo user ${ids.userId}, vendor ${ids.vendorId}, vehicle ${ids.vehicleId}`);

console.log("Starting API with OpenTelemetry preload");
const api = spawn(
  process.execPath,
  ["--import", "./backend/instrumentation.mjs", "backend/server.js"],
  { stdio: "inherit", env: process.env }
);
const apiExit = new Promise((resolve) => api.once("exit", resolve));

const summary = { razorpay: {}, bookCar: {}, email: {} };
const tally = (step, result) => {
  summary[step][result.status] = (summary[step][result.status] ?? 0) + 1;
};

try {
  await waitForPort(3000);

  const signIn = await call("/api/auth/signin", {
    body: { email: DEMO_USER_EMAIL, password: DEMO_PASSWORD },
  });
  if (!signIn.ok) throw new Error(`sign in failed with status ${signIn.status}`);
  const { accessToken, refreshToken } = signIn.data;
  console.log("Signed in as the demo user");

  for (let i = 0; i < ITERATIONS; i++) {
    const days = 1 + (i % 3);
    const pickupDate = new Date(Date.now() + (i + 1) * 7 * DAY);
    const dropoffDate = new Date(pickupDate.getTime() + days * DAY);
    const totalPrice = vehicle.price * days;
    const trip = {
      user_id: ids.userId,
      vehicle_id: ids.vehicleId,
      totalPrice,
      pickupDate,
      dropoffDate,
      pickup_district: vehicle.district,
      pickup_location: vehicle.location,
      dropoff_location: vehicle.location,
    };

    const order = await call("/api/user/razorpay", {
      headers: { Authorization: `Bearer ${refreshToken},${accessToken}` },
      body: trip,
    });
    tally("razorpay", order);

    const booking = await call("/api/user/bookCar", {
      body: {
        ...trip,
        razorpayOrderId: order.ok ? order.data.id : `order_demo_${Date.now()}`,
        razorpayPaymentId: `pay_demo_${Date.now()}`,
      },
    });
    tally("bookCar", booking);

    let email = { status: "skipped" };
    if (booking.ok) {
      email = await call("/api/user/sendBookingDetailsEamil", {
        body: {
          toEmail: DEMO_USER_EMAIL,
          data: [{ bookingDetails: booking.data.booked, vehicleDetails: vehicle }],
        },
        timeout: 5000,
      });
    }
    tally("email", email);

    console.log(
      `Run ${i + 1}/${ITERATIONS}: razorpay=${order.status} bookCar=${booking.status} email=${email.status}`
    );
    await sleep(1500);
  }

  console.log("Summary (status: count):");
  for (const [step, counts] of Object.entries(summary)) {
    console.log(`  ${step}: ${JSON.stringify(counts)}`);
  }
  console.log("Waiting 10s for the OTLP exporters to flush");
  await sleep(10000);
} finally {
  api.kill("SIGTERM");
  await apiExit;
  console.log("API stopped. Run npm run demo:down to stop MongoDB.");
}
