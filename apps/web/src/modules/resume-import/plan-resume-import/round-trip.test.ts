// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import type { AppDb } from "@/data-access-layer/event-sourced/collection";
import { assembleResumeDetail } from "@/data-access-layer/event-sourced/resume/assemble-resume-detail";
import { snapshotEventSourcedResume } from "@/data-access-layer/event-sourced/resume/snapshot-resume";
import { openTestAppDb } from "@/data-access-layer/event-sourced/testing/app-test-db";
import { resumeDetailToDocument } from "@/data-access-layer/resume/resume-converters";
import { emptyResumeLayout, type ResumeLayout } from "@/features/resume/resume-layout";
import { SECTION_KEYS, type ResumeDocumentV1 } from "@/features/resume/resume-schema";
import { applyResumeImport, planResumeImport } from "../plan-resume-import";

const ts = { createdAt: 1, updatedAt: 1 };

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

function counts() {
  const c = db.collections;
  return {
    experiences: c.resumeExperience.toArray.length,
    bullets: c.resumeExperienceBullet.toArray.length,
    education: c.resumeEducation.toArray.length,
    educationBullets: c.resumeEducationBullet.toArray.length,
    projects: c.resumeProject.toArray.length,
    talks: c.resumeTalk.toArray.length,
    skills: c.resumeSkill.toArray.length,
    skillGroups: c.resumeSkillGroup.toArray.length,
    contacts: c.resumeContact.toArray.length,
    links: c.resumeLink.toArray.length,
    summaries: c.resumeSummary.toArray.length,
    notes: c.resumeNote.toArray.length,
  };
}

const richDoc = emptyDoc({
  header: {
    enabled: true,
    fullName: "Ada Lovelace",
    headline: "Engineer",
    email: "ada@example.com",
    location: "London",
    links: [{ label: "GitHub", url: "https://github.com/ada" }],
  },
  summary: { enabled: true, text: "Builds analytical engines." },
  experience: {
    enabled: true,
    items: [
      {
        company: "Acme",
        role: "Engineer",
        start: "2020-01",
        end: "Present",
        bullets: ["Shipped the engine", "Wrote the notes"],
      },
    ],
  },
  education: {
    enabled: true,
    items: [{ school: "UCL", degree: "BSc", field: "Maths", year: "2019", bullets: ["First"] }],
  },
  projects: {
    enabled: true,
    items: [
      {
        name: "Engine",
        url: "https://github.com/ada/engine",
        description: "A machine",
        tech: ["TypeScript"],
      },
    ],
  },
  talks: {
    enabled: true,
    items: [{ title: "On Engines", event: "RSC", date: "1843", links: [] }],
  },
  skills: {
    enabled: true,
    groups: [
      { name: "Languages", items: ["TypeScript", "Rust"] },
      { name: "Frameworks", items: ["React", "TypeScript"] },
    ],
  },
  notes: { enabled: true, label: "Cover letter", text: "Hello" },
});

describe("planResumeImport / applyResumeImport round trips", () => {
  it("re-importing a résumé's own document adds no rows and only links", async () => {
    insertResume("r1");
    applyResumeImport(db, plan(richDoc));
    const before = counts();

    const detail = assembleResumeDetail("r1", snapshotEventSourcedResume(db, "r1"));
    if (!detail) throw new Error("no résumé");
    const again = plan(resumeDetailToDocument(detail));
    for (const group of again.groups) {
      for (const entry of group.entries)
        expect([entry.key, entry.defaultAction]).toEqual([entry.key, "link"]);
    }
    applyResumeImport(db, again);

    expect(counts()).toEqual(before);
  });

  it("writes every section and one skill row per distinct name", () => {
    insertResume("r1");
    applyResumeImport(db, plan(richDoc));

    expect(counts()).toEqual({
      experiences: 1,
      bullets: 2,
      education: 1,
      educationBullets: 1,
      projects: 1,
      talks: 1,
      skills: 3,
      skillGroups: 2,
      contacts: 2,
      links: 1,
      summaries: 1,
      notes: 1,
    });
    const layout = db.collections.resume.get("r1")?.layout;
    expect(layout?.experiences[0]?.bullets).toHaveLength(2);
    expect(layout?.skillGroups.map((group) => group.skills.length)).toEqual([2, 2]);
    expect(db.collections.resume.get("r1")?.fullName).toBe("Ada Lovelace");
  });
});
