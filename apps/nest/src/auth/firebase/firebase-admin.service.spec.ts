import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FirebaseAdminService } from "./firebase-admin.service.js";

const mocks = vi.hoisted(() => ({
  getApps: vi.fn(),
  initializeApp: vi.fn(),
  applicationDefault: vi.fn(),
  getAuth: vi.fn(),
  verifyIdToken: vi.fn(),
}));

vi.mock("firebase-admin/app", () => ({
  getApps: mocks.getApps,
  initializeApp: mocks.initializeApp,
  applicationDefault: mocks.applicationDefault,
}));
vi.mock("firebase-admin/auth", () => ({ getAuth: mocks.getAuth }));

async function createService({ emulatorHost }: { emulatorHost?: string }) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      FirebaseAdminService,
      {
        provide: ConfigService,
        useValue: {
          get: (key: string) => {
            if (key === "FIREBASE_PROJECT_ID") return "test-project";
            if (key === "FIREBASE_AUTH_EMULATOR_HOST") return emulatorHost;
            return undefined;
          },
        },
      },
    ],
  }).compile();
  return moduleRef.get(FirebaseAdminService);
}

const originalEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;

afterEach(() => {
  if (originalEmulatorHost === undefined) delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  else process.env.FIREBASE_AUTH_EMULATOR_HOST = originalEmulatorHost;
  vi.clearAllMocks();
});

describe("FirebaseAdminService", () => {
  it("uses credential-free initialization with the Auth emulator", async () => {
    mocks.getApps.mockReturnValue([]);
    mocks.initializeApp.mockReturnValue({ name: "test-app" });
    mocks.getAuth.mockReturnValue({ verifyIdToken: mocks.verifyIdToken });
    mocks.verifyIdToken.mockResolvedValue({ uid: "firebase-user" });
    const service = await createService({ emulatorHost: "host.docker.internal:19099" });

    await expect(service.verifyIdToken({ token: "emulator-token" })).resolves.toEqual({
      uid: "firebase-user",
    });
    expect(mocks.initializeApp).toHaveBeenCalledWith({ projectId: "test-project" });
    expect(mocks.applicationDefault).not.toHaveBeenCalled();
  });

  it("uses application default credentials outside the emulator", async () => {
    mocks.getApps.mockReturnValue([]);
    mocks.applicationDefault.mockReturnValue("adc");
    mocks.initializeApp.mockReturnValue({ name: "test-app" });
    mocks.getAuth.mockReturnValue({ verifyIdToken: mocks.verifyIdToken });
    mocks.verifyIdToken.mockResolvedValue({ uid: "firebase-user" });
    const service = await createService({});

    await service.verifyIdToken({ token: "live-token" });
    expect(mocks.initializeApp).toHaveBeenCalledWith({
      credential: "adc",
      projectId: "test-project",
    });
  });
});
