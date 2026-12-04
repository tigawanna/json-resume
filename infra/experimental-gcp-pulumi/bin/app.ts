#!/usr/bin/env node
import { createProgram } from "../lib/program/index.js";

const program = await createProgram();

/** Public API origin (Firebase API Gateway). Use as VITE_NEST_API_URL. */
export const gatewayUrl = program.outputs.gatewayUrl;
/** Cloud Run service running apps/nest (`cravfted-nest`). */
export const nestApiServiceName = program.outputs.nestApiServiceName;
/** Cloud Run Job that squashes sync_event (`cravfted-event-log-compactor`). */
export const eventLogCompactorJobName = program.outputs.eventLogCompactorJobName;
/** Cloud Scheduler cron for that job (`cravfted-weekly-compactor`). */
export const weeklyCompactorScheduleName = program.outputs.weeklyCompactorScheduleName;
export const budgetId = program.outputs.budgetId;
