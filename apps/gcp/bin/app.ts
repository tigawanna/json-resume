#!/usr/bin/env node
import { createProgram } from "../lib/program/index.js";

const program = await createProgram();

export const gatewayUrl = program.outputs.gatewayUrl;
export const nestServiceName = program.outputs.nestServiceName;
export const compactionJobName = program.outputs.compactionJobName;
export const schedulerName = program.outputs.schedulerName;
export const budgetId = program.outputs.budgetId;
