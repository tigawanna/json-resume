import { describe, expect, it } from "vitest";
import { collectSkillNames } from "./skill-groups.js";

describe("legacy import skill names", () => {
  it("skips malformed layouts and deleted skills", () => {
    const names = collectSkillNames({
      resumes: [{ layout: null }, { layout: { skillGroups: [{ id: "group", skills: ["gone"] }] } }],
      skills: [],
    });
    expect(names.get("group")).toEqual([]);
  });
});
