import { z } from "zod";

const emailSchema = z.email().max(254);

export const userSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  email: emailSchema,
});

export type User = z.infer<typeof userSchema>;

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(256),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const loginResponseSchema = z.object({
  user: userSchema,
});

export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const forgotPasswordRequestSchema = z.object({
  email: emailSchema,
});

export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const confirmForgotPasswordRequestSchema = z.object({
  email: emailSchema,
  code: z.string().min(1),
  newPassword: z.string().min(1),
});

export type ConfirmForgotPasswordRequest = z.infer<
  typeof confirmForgotPasswordRequestSchema
>;

export const forgotPasswordAcceptedSchema = z.object({
  status: z.literal("accepted"),
});

export type ForgotPasswordAccepted = z.infer<
  typeof forgotPasswordAcceptedSchema
>;
