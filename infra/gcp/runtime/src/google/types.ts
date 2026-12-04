export type CloudRunService = {
  scaling?: { scalingMode?: string; manualInstanceCount?: number };
};

export type CloudRunOperation = {
  name?: string;
  done?: boolean;
  error?: { message?: string };
};

export type SchedulerJob = { state?: string };

export type ConsumerService = { state?: string };

export function readCloudRunService({ data }: { data: unknown }): CloudRunService {
  const root = requireRecord({ data, label: "Cloud Run service" });
  if (root.scaling === undefined) return {};
  const scaling = requireRecord({ data: root.scaling, label: "Cloud Run scaling" });
  return {
    scaling: {
      scalingMode: optionalString({ value: scaling.scalingMode }),
      manualInstanceCount: optionalNumber({ value: scaling.manualInstanceCount }),
    },
  };
}

export function readCloudRunOperation({ data }: { data: unknown }): CloudRunOperation {
  const root = requireRecord({ data, label: "Cloud Run operation" });
  const error =
    root.error === undefined
      ? undefined
      : requireRecord({ data: root.error, label: "operation error" });
  return {
    name: optionalString({ value: root.name }),
    done: root.done === true,
    error: error ? { message: optionalString({ value: error.message }) } : undefined,
  };
}

export function readSchedulerJob({ data }: { data: unknown }): SchedulerJob {
  const root = requireRecord({ data, label: "Cloud Scheduler job" });
  return { state: optionalString({ value: root.state }) };
}

export function readConsumerService({ data }: { data: unknown }): ConsumerService {
  const root = requireRecord({ data, label: "Service Usage service" });
  return { state: optionalString({ value: root.state }) };
}

function requireRecord({ data, label }: { data: unknown; label: string }): Record<string, unknown> {
  if (!isRecord(data)) throw new Error(`Invalid ${label}`);
  return data;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString({ value }: { value: unknown }) {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error("Invalid string in Google API response");
  return value;
}

function optionalNumber({ value }: { value: unknown }) {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Invalid number in Google API response");
  }
  return value;
}
