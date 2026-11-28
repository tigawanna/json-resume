import type { Segment } from "@/components/prompt-area/types";
import { describe, expect, it } from "vite-plus/test";
import { attachChip, serializeSegments } from "./resume-ai-prompt";

function chip(trigger: string, value: string, displayText: string, data?: unknown): Segment {
  return { type: "chip", trigger, value, displayText, ...(data === undefined ? {} : { data }) };
}

function text(value: string): Segment {
  return { type: "text", text: value };
}

describe("serializeSegments", () => {
  it("appends directive instructions, with or without the slash", () => {
    const message = serializeSegments([
      chip("/", "/tailor", "tailor"),
      text(" for this role "),
      chip("/", "fit-analysis", "fit-analysis"),
      chip("/", "nope", "nope"),
    ]);
    expect(message.split("\n\n")[0]).toBe("/tailor for this role /fit-analysis/nope");
    expect(message).toContain("/tailor: Tailor this resume");
    expect(message).toContain("/fit-analysis: Analyze how well");
    expect(message).not.toContain("/nope:");
  });

  it("lists focus sections once", () => {
    const message = serializeSegments([
      text("tighten "),
      chip("#", "summary", "summary"),
      text(" and "),
      chip("#", "experience", "experience"),
      chip("#", "summary", "summary"),
    ]);
    expect(message).toContain("Focus sections: summary, experience (");
  });

  it("groups attachments into one block per type", () => {
    const resume = attachChip({ kind: "resume", id: "r1", name: "Backend" });
    const experience = attachChip({ kind: "experience", id: "e1", name: "Engineer at Acme" });
    const bullet = attachChip({ kind: "experience_bullet", id: "b1", name: "Cut p95 by 40%" });
    const message = serializeSegments([
      text("use "),
      chip(resume.trigger, resume.value, resume.displayText, resume.data),
      chip(experience.trigger, experience.value, experience.displayText, experience.data),
      chip(bullet.trigger, bullet.value, bullet.displayText, bullet.data),
      chip(bullet.trigger, bullet.value, bullet.displayText, bullet.data),
    ]);
    expect(message).toContain('Referenced resumes:\n- "Backend" (id: r1)');
    expect(message).toContain(
      'Referenced experiences:\n- "Engineer at Acme" (section: experience, id: e1)',
    );
    expect(message).toContain(
      'Referenced bullets:\n- "Cut p95 by 40%" (section: experience_bullet, id: b1)',
    );
    expect(message.match(/b1/g)).toHaveLength(1);
  });

  it("includes a one-off assistant skill's instructions and skips the body of a default", () => {
    const custom = attachChip({
      kind: "assistant_skill",
      id: "s1",
      name: "Voice",
      body: "Write the way I talk.",
    });
    const loaded = attachChip({
      kind: "assistant_skill",
      id: "s2",
      name: "Developer bullets",
      body: "should not be repeated",
      isDefault: true,
    });
    const message = serializeSegments([
      text("use "),
      chip(custom.trigger, custom.value, custom.displayText, custom.data),
      chip(loaded.trigger, loaded.value, loaded.displayText, loaded.data),
    ]);
    expect(message).toContain('Referenced assistant skills:\n- "Voice"');
    expect(message).toContain("Write the way I talk.");
    expect(message).toContain("already loaded");
    expect(message).not.toContain("should not be repeated");
  });
});
