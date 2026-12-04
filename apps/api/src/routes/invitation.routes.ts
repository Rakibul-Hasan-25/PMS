
import { Router } from "express";

import {
  authenticate,
} from "../middleware/auth.middleware.js";

import {
  requireOwner,
} from "../middleware/require-owner.js";

import {
  createInvitationController,
  getInvitationsController,
  revokeInvitationController,
  acceptInvitationController,
} from "../controllers/invitation.controller.js";

const router = Router();

// Public endpoint:
// The invited employee does not have an account yet.
router.post(
  "/accept",
  acceptInvitationController,
);

// The following endpoints require an authenticated Owner.
router.use(authenticate);
router.use(requireOwner);

// Create invitation.
router.post(
  "/",
  createInvitationController,
);

// List invitations.
router.get(
  "/",
  getInvitationsController,
);

// Revoke invitation.
router.delete(
  "/:invitationId",
  revokeInvitationController,
);

export default router;
