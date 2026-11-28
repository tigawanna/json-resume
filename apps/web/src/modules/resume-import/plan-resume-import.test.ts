// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { openTestAppDb } from "@/data-access-layer/event-sourced/testing/app-test-db";
import type { AppDb } from "@/data-access-layer/event-sourced/collection";
import { emptyResumeLayout, type ResumeLayout } from "@/features/resume/resume-layout";
import { SECTION_KEYS, type ResumeDocumentV1 } from "@/features/resume/resume-schema";
import { applyResumeImport, planResumeImport, type ResumeImportPlan } from "./plan-resume-import";
import type { ImportAction, ImportEntry } from "./reconcile";

const ts = { createdAt: 1, updatedAt: 1 };
const lib = { userId: "u1", searchableText: "", embedding: null, embeddingModel: null, ...ts };

let handle: ReturnType<typeof openTestAppDb>;
let db: AppDb;

beforeEach(async () => {
  handle = openTestAppDb();
  db = await handle.ensureDb();
});

afterEach(() => handle.close());

function insertResume(id: string, layout?: Partial<ResumeLayout>) {
  db.collections.resume.insert({
    layout: { ...emptyResumeLayout(), ...layout },
    id,
    userId: "u1",
    name: id,
    fullName: "Ada",
    headline: "",
    description: "",
    jobId: null,
    templateId: "classic",
    searchableText: "",
    embedding: null,
    embeddingModel: null,
    ...ts,
  });
}

function emptyDoc(overrides: Partial<ResumeDocumentV1> = {}): ResumeDocumentV1 {
  return {
    version: 1,
    meta: { templateId: "classic" },
    sectionOrder: [...SECTION_KEYS],
    header: { enabled: true, fullName: "Ada", headline: "", email: "", location: "", links: [] },
    summary: { enabled: true, text: "" },
    experience: { enabled: true, items: [] },
    education: { enabled: true, items: [] },
    projects: { enabled: true, items: [] },
    talks: { enabled: true, items: [] },
    skills: { enabled: true, groups: [] },
    notes: { enabled: false, label: "Notes", text: "" },
    ...overrides,
  };
}

function plan(doc: ResumeDocumentV1, resumeId = "r1") {
  return planResumeImport(db, { resumeId, userId: "u1" }, doc);
}

function entries(importPlan: ResumeImportPlan, section: ImportEntry["section"]) {
  return importPlan.groups.find((group) => group.section === section)?.entries ?? [];
}

describe("planResumeImport / applyResumeImport", () => {
  it("links a repeated item to the one added earlier in the same import", () => {
    insertResume("r1");
    const item = { company: "Acme", role: "Engineer", start: "2020", end: "", bullets: [] };
    const importPlan = plan(emptyDoc({ experience: { enabled: true, items: [item, item] } }));
    const [first, second] = entries(importPlan, "experiences");
    expect(first?.defaultAction).toBe("create");
    expect(second?.match?.earlierEntry).toBe(true);

    applyResumeImport(db, importPlan);
    expect(db.collections.resumeExperience.toArray).toHaveLength(1);
    expect(db.collections.resume.get("r1")?.layout?.experiences).toHaveLength(1);
  });

  it("keeps shared prose by default and rewrites it when chosen", () => {
    db.collections.resumeProject.insert({
      id: "p1",
      name: "Engine",
      url: "https://github.com/ada/engine",
      homepageUrl: "",
      description: "Original wording",
      tech: "[]",
      sortOrder: 0,
      ...lib,
    });
    insertResume("r1");
    insertResume("r2", { projects: ["p1"] });

    const doc = emptyDoc({
      projects: {
        enabled: true,
        items: [
          {
            name: "Engine",
            url: "https://github.com/ada/engine",
            description: "Tailored wording",
            tech: [],
          },
        ],
      },
    });
    const kept = plan(doc);
    const [project] = entries(kept, "projects");
    expect(project).toMatchObject({ usedElsewhere: 1, defaultAction: "keep" });
    expect(project?.actions).toEqual(["update", "keep"]);
    applyResumeImport(db, kept);
    expect(db.collections.resumeProject.get("p1")?.description).toBe("Original wording");

    const updated = plan(doc);
    const choices = new Map<string, ImportAction>([[`projects:0`, "update"]]);
    applyResumeImport(db, updated, choices);
    expect(db.collections.resumeProject.get("p1")?.description).toBe("Tailored wording");
    expect(db.collections.resumeProject.toArray).toHaveLength(1);
  });

  it("adds only new education bullets", () => {
    insertResume("r1");
    const doc = emptyDoc({
      education: {
        enabled: true,
        items: [{ school: "UCL", degree: "BSc", year: "2019", bullets: ["First"] }],
      },
    });
    applyResumeImport(db, plan(doc));
    const next = structuredClone(doc);
    next.education.items[0]!.bullets = ["First", "Prize"];
    applyResumeImport(db, plan(next));

    expect(db.collections.resumeEducation.toArray).toHaveLength(1);
    expect(db.collections.resumeEducationBullet.toArray.map((row) => row.text).sort()).toEqual([
      "First",
      "Prize",
    ]);
  });
});
