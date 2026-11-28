// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { resumeDetailToDocument } from "@/data-access-layer/resume/resume-converters";
import { emptyResumeLayout, type ResumeLayout } from "@/features/resume/resume-layout";
import type { AppDb } from "../../collection";
import { assembleResumeDetail } from "../../resume/assemble-resume-detail";
import { openTestAppDb } from "../../testing/app-test-db";
import { cloneResume } from "../clone-resume";
import { createEventSourcedResumeWorkspace } from "../event-sourced-resume-workspace";
import { snapshotEventSourcedResume } from "../snapshot-resume";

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
    ...(layout ? { layout: { ...emptyResumeLayout(), ...layout } } : {}),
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

function insertExperience(id: string, bulletIds: string[]) {
  db.collections.resumeExperience.insert({
    id,
    company: id,
    role: "Engineer",
    startDate: "2020",
    endDate: "",
    location: "",
    sortOrder: 0,
    ...lib,
  });
  bulletIds.forEach((bulletId, sortOrder) => {
    db.collections.resumeExperienceBullet.insert({
      id: bulletId,
      experienceId: id,
      text: `${bulletId} text`,
      sortOrder,
      ...lib,
    });
  });
}

function workspace(resumeId: string) {
  const snapshots = snapshotEventSourcedResume(db, resumeId);
  const detail = assembleResumeDetail(resumeId, snapshots);
  if (!detail) throw new Error(`no résumé ${resumeId}`);
  return createEventSourcedResumeWorkspace(db, detail, snapshots);
}

function detailOf(resumeId: string) {
  return assembleResumeDetail(resumeId, snapshotEventSourcedResume(db, resumeId));
}

function layoutOf(resumeId: string) {
  return db.collections.resume.get(resumeId)?.layout;
}

describe("event-sourced résumé workspace (library writes)", () => {
  it("saves a target job with only a description, links it, and edits it in place", async () => {
    insertResume("r1");
    const target = { description: "Build things", company: "", title: "", location: "", url: "" };

    const { id } = await workspace("r1").saveTargetJob(target);
    expect(db.collections.resume.get("r1")?.jobId).toBe(id);
    expect(detailOf("r1")?.jobDescription).toBe("Build things");

    await workspace("r1").saveTargetJob({ ...target, company: "Acme", title: "Engineer" });
    expect(db.collections.job.toArray).toHaveLength(1);
    expect(detailOf("r1")?.job).toMatchObject({ id, company: "Acme", title: "Engineer" });

    await workspace("r1").attachJob(null);
    expect(detailOf("r1")?.job).toBeNull();
    expect(db.collections.job.toArray).toHaveLength(1);
  });

  it("linking a job drops a legacy pasted description from the résumé row", async () => {
    insertResume("r1");
    db.collections.resume.update("r1", (draft) => {
      Reflect.set(draft, "jobDescription", "Old posting");
    });
    expect(detailOf("r1")?.jobDescription).toBe("Old posting");

    const { id } = await workspace("r1").saveTargetJob({
      description: "New posting",
      company: "",
      title: "",
      location: "",
      url: "",
    });
    expect(detailOf("r1")?.job?.id).toBe(id);
    expect(detailOf("r1")?.jobDescription).toBe("New posting");

    await workspace("r1").attachJob(null);
    expect(detailOf("r1")?.jobDescription).toBe("");
  });

  it("clones a résumé as one row with a copy of its layout", async () => {
    insertResume("r1", { experiences: [{ id: "e1", bullets: ["b1"] }] });
    insertExperience("e1", ["b1"]);

    const { resumeId } = await cloneResume(db, "r1", { name: "copy" });

    expect(layoutOf(resumeId)?.experiences).toEqual([{ id: "e1", bullets: ["b1"] }]);
    expect(db.collections.resume.toArray).toHaveLength(2);
    expect(detailOf(resumeId)?.experiences.map((row) => row.id)).toEqual(["e1"]);
  });

  it("saves a phone contact once and attaches the library row to another résumé", async () => {
    insertResume("r1");
    insertResume("r2");

    await workspace("r1").updateContacts([
      { type: "email", value: "ada@example.com", label: "Email" },
      { type: "phone", value: "+1 555 0100", label: "Mobile" },
    ]);

    // one library row per contact, layout points at both
    expect(db.collections.resumeContact.toArray).toHaveLength(2);

    const ws2 = workspace("r2");
    const contactSearch = ws2.searches?.contacts;
    if (!contactSearch) throw new Error("contacts search missing");
    const hits = await contactSearch("");
    const phone = hits.find((row) => row.type === "phone");
    if (!phone) throw new Error("phone contact not in library search");
    await ws2.attachLibraryRows("contacts", [phone.id]);

    const detail = detailOf("r2");
    expect(detail?.contacts.map((row) => row.id)).toEqual([phone.id]);
    expect(detail?.contacts.map((row) => row.value)).toEqual(["+1 555 0100"]);

    // the phone contact flows into the résumé document header
    const doc = resumeDetailToDocument(detailOf("r1")!);
    expect(doc.header.contacts).toEqual([{ type: "phone", value: "+1 555 0100", label: "Mobile" }]);
  });

  it("propagates label edits to a shared contact and link", async () => {
    insertResume("r1");
    insertResume("r2");
    const ws1 = workspace("r1");
    await ws1.updateContacts([{ type: "phone", value: "+1 555 0100", label: "Mobile" }]);
    await ws1.updateLinks([{ label: "Portfolio", url: "https://example.dev" }]);

    // a second résumé already picked both library rows
    const ws2 = workspace("r2");
    const contactSearch = ws2.searches?.contacts;
    if (!contactSearch) throw new Error("contacts search missing");
    const hits = await contactSearch("");
    const phone = hits.find((row) => row.type === "phone");
    if (!phone) throw new Error("phone contact not in library search");
    await ws2.attachLibraryRows("contacts", [phone.id]);
    const linkSearch = ws2.searches?.links;
    if (!linkSearch) throw new Error("links search missing");
    const linkHits = await linkSearch("example.dev");
    if (!linkHits[0]) throw new Error("link not in library search");
    await ws2.attachLibraryRows("links", [linkHits[0].id]);

    // relabeling propagates to the same library row, no duplicate is created
    await ws2.updateContacts([{ type: "Phone", value: "+1 555 0100", label: "Mobile line" }]);
    await ws2.updateLinks([{ label: "Homepage", url: "https://example.dev" }]);

    expect(db.collections.resumeContact.toArray).toHaveLength(1);
    expect(db.collections.resumeLink.toArray).toHaveLength(1);
    expect(db.collections.resumeContact.toArray[0]?.label).toBe("Mobile line");
    expect(db.collections.resumeLink.toArray[0]?.label).toBe("Homepage");
    // résumé 1 shows the new labels too
    expect(detailOf("r1")?.contacts[0]?.label).toBe("Mobile line");
    expect(detailOf("r1")?.links[0]?.label).toBe("Homepage");
  });
});
