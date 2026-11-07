import { describe, expect, it } from "vitest";
import {
  diagnosticTypeSchema,
  genderSchema,
  patientTestStatusSchema,
  processStatusSchema,
  reyShamatiListTypeSchema,
  reyVisualAccuracyLevelSchema,
  testKindSchema,
  type DiagnosticType,
  type Gender,
  type PatientTestStatus,
  type ProcessStatus,
  type ReyShamatiListType,
  type ReyVisualAccuracyLevel,
  type TestKind,
} from "./domain-enums";

type EnumSchema = {
  options: readonly string[];
  parse: (value: string) => string;
  safeParse: (value: unknown) => { success: boolean };
};

function expectClosedEnum(schema: EnumSchema, values: readonly string[]): void {
  expect([...schema.options]).toEqual([...values]);
  for (const value of values) {
    expect(schema.parse(value)).toBe(value);
  }
  expect(schema.safeParse("NOT_A_VALUE").success).toBe(false);
  expect(schema.safeParse("").success).toBe(false);
  expect(schema.safeParse(null).success).toBe(false);
}

describe("domain enums", () => {
  it("accepts only Gender values", () => {
    const male: Gender = "MALE";
    expectClosedEnum(genderSchema, ["MALE", "FEMALE"]);
    expect(genderSchema.parse(male)).toBe("MALE");
  });

  it("accepts only DiagnosticType values", () => {
    const didactic: DiagnosticType = "DIDACTIC";
    expectClosedEnum(diagnosticTypeSchema, [
      "DIDACTIC",
      "PSYCHODIAGNOSTIC",
      "PSYCHOEDUCATIONAL",
      "COMMUNICATION",
    ]);
    expect(diagnosticTypeSchema.parse(didactic)).toBe("DIDACTIC");
  });

  it("accepts only ProcessStatus values", () => {
    const draft: ProcessStatus = "DRAFT";
    expectClosedEnum(processStatusSchema, [
      "DRAFT",
      "TESTS_IN_PROGRESS",
      "READY_FOR_REPORT",
      "REPORT_IN_PROGRESS",
      "LOCKED",
    ]);
    expect(processStatusSchema.parse(draft)).toBe("DRAFT");
  });

  it("accepts only TestKind values", () => {
    const internal: TestKind = "INTERNAL";
    expectClosedEnum(testKindSchema, ["INTERNAL", "EXTERNAL"]);
    expect(testKindSchema.parse(internal)).toBe("INTERNAL");
  });

  it("accepts only PatientTestStatus values", () => {
    const notStarted: PatientTestStatus = "NOT_STARTED";
    expectClosedEnum(patientTestStatusSchema, [
      "NOT_STARTED",
      "IN_PROGRESS",
      "AWAITING_CONCLUSION",
      "COMPLETED",
    ]);
    expect(patientTestStatusSchema.parse(notStarted)).toBe("NOT_STARTED");
  });

  it("accepts only ReyVisualAccuracyLevel values", () => {
    const accurate: ReyVisualAccuracyLevel = "ACCURATE";
    expectClosedEnum(reyVisualAccuracyLevelSchema, [
      "ACCURATE",
      "INACCURATE_BUT_RECOGNIZABLE",
      "UNRECOGNIZABLE",
      "MISSING",
    ]);
    expect(reyVisualAccuracyLevelSchema.parse(accurate)).toBe("ACCURATE");
  });

  it("accepts only ReyShamatiListType values", () => {
    const listA: ReyShamatiListType = "LIST_A";
    expectClosedEnum(reyShamatiListTypeSchema, [
      "LIST_A",
      "LIST_B",
      "RECOGNITION",
    ]);
    expect(reyShamatiListTypeSchema.parse(listA)).toBe("LIST_A");
  });
});
