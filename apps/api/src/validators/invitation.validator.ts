
import { z } from "zod";

export const createInvitationSchema = z.object({
  invitedName: z.string().trim().min(2).max(200),
  email: z.string().trim().email().max(255),
  roleCode: z.string().trim().min(1).max(100),
});

export const acceptInvitationSchema = z.object({
  token: z.string().trim().min(32).max(512),
  password: z.string().min(10).max(128),
});

export type CreateInvitationInput =
  z.infer<typeof createInvitationSchema>;

export type AcceptInvitationInput =
  z.infer<typeof acceptInvitationSchema>;
