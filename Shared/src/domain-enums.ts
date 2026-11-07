import { z } from "zod";

export const genderSchema = z.enum(["MALE", "FEMALE"]);
export type Gender = z.infer<typeof genderSchema>;

export const diagnosticTypeSchema = z.enum([
  "DIDACTIC",
  "PSYCHODIAGNOSTIC",
  "PSYCHOEDUCATIONAL",
  "COMMUNICATION",
]);
export type DiagnosticType = z.infer<typeof diagnosticTypeSchema>;

export const processStatusSchema = z.enum([
  "DRAFT",
  "TESTS_IN_PROGRESS",
  "READY_FOR_REPORT",
  "REPORT_IN_PROGRESS",
  "LOCKED",
]);
export type ProcessStatus = z.infer<typeof processStatusSchema>;

export const testKindSchema = z.enum(["INTERNAL", "EXTERNAL"]);
export type TestKind = z.infer<typeof testKindSchema>;

export const patientTestStatusSchema = z.enum([
  "NOT_STARTED",
  "IN_PROGRESS",
  "AWAITING_CONCLUSION",
  "COMPLETED",
]);
export type PatientTestStatus = z.infer<typeof patientTestStatusSchema>;

export const reyVisualAccuracyLevelSchema = z.enum([
  "ACCURATE",
  "INACCURATE_BUT_RECOGNIZABLE",
  "UNRECOGNIZABLE",
  "MISSING",
]);
export type ReyVisualAccuracyLevel = z.infer<
  typeof reyVisualAccuracyLevelSchema
>;

export const reyShamatiListTypeSchema = z.enum([
  "LIST_A",
  "LIST_B",
  "RECOGNITION",
]);
export type ReyShamatiListType = z.infer<typeof reyShamatiListTypeSchema>;
