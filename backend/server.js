import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import userRoute from "./routes/userRoute.js";
import authRoute from "./routes/authRoute.js";
import adminRoute from './routes/adminRoute.js'
import vendorRoute from './routes/venderRoute.js'
import cors from 'cors'
import cookieParser from "cookie-parser";
import { cloudinaryConfig } from "./utils/cloudinaryConfig.js";
import { logger, scrubEmails } from "./utils/logger.js";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { errorType } from "./utils/telemetry.js";


const App = express();


App.use(express.json());
App.use(cookieParser())


dotenv.config();
const port = 3000;

mongoose
  .connect(process.env.mongo_uri)
  .then(() => logger.info("connected"))
  .catch((error) => logger.error({ err: error }, "mongodb connection failed"));

  

App.listen(port, () => {
  logger.info("server listening !");
});

const allowedOrigins = ['https://rent-a-ride-two.vercel.app', 'http://localhost:5173']; // Add allowed origins here

App.use(
  cors({
    origin: allowedOrigins,
    methods:['GET', 'PUT', 'POST' ,'PATCH','DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'traceparent', 'tracestate'],
    credentials: true, // Enables the Access-Control-Allow-Credentials header
  })
);


App.use('*', cloudinaryConfig);

// App.get('/*', (req, res) => res.sendFile(resolve(__dirname, '../public/index.html')));


App.use("/api/user", userRoute);
App.use("/api/auth", authRoute);
App.use("/api/admin",adminRoute);
App.use("/api/vendor",vendorRoute)



App.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  const message = err.message || "internal server error";
  const span = trace.getActiveSpan();
  span?.recordException({
    name: errorType(err),
    message: scrubEmails(message),
    stack: scrubEmails(err.stack),
  });
  if (statusCode >= 500) {
    span?.setStatus({ code: SpanStatusCode.ERROR, message: "request failed" });
    span?.setAttribute("error.type", errorType(err));
    logger.error({ err, statusCode }, "request failed");
  } else {
    logger.warn({ err, statusCode }, "request failed");
  }
  return res.status(statusCode).json({
    succes: false,
    message,
    statusCode,
  });
});
