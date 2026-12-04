import { z } from "zod";

import {
  emailSchema,
  passwordSchema,
} from "@/lib/validations/common";

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required."),
});

export const invitationAcceptanceSchema = z.object({
  password: passwordSchema,
  confirmPassword: z.string().min(1, "Please confirm your password."),
}).refine(
  (data) => data.password === data.confirmPassword,
  {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  },
);

export type LoginFormValues = z.infer<typeof loginSchema>;
export type InvitationAcceptanceFormValues = z.infer<
  typeof invitationAcceptanceSchema
>;