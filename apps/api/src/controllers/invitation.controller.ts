
import type { Request, Response } from "express";

import {
  createInvitation,
  getInvitations,
  cancelInvitation,
  acceptInvitation,
  InvitationError,
} from "../services/invitation.service.js";

import {
  createInvitationSchema,
  acceptInvitationSchema,
} from "../validators/invitation.validator.js";

import { z } from "zod";

const invitationIdSchema = z.string().uuid();

function sendInvitationError(
  res: Response,
  error: unknown,
): void {
  if (error instanceof InvitationError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
    return;
  }

  console.error("Invitation controller error:", error);

  res.status(500).json({
    success: false,
    message: "An unexpected invitation error occurred.",
  });
}

// -----------------------------------------------------
// CREATE INVITATION
// -----------------------------------------------------

export async function createInvitationController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = createInvitationSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid invitation information.",
      errors: validation.error.issues,
    });
    return;
  }

  if (!req.authUser) {
    res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
    return;
  }

  try {
    const result = await createInvitation({
      ...validation.data,
      invitedBy: req.authUser.id,
    });

    res.status(201).json(result);
  } catch (error) {
    sendInvitationError(res, error);
  }
}

// -----------------------------------------------------
// LIST INVITATIONS
// -----------------------------------------------------

export async function getInvitationsController(
  _req: Request,
  res: Response,
): Promise<void> {
  try {
    const result = await getInvitations();
    res.status(200).json(result);
  } catch (error) {
    sendInvitationError(res, error);
  }
}

// -----------------------------------------------------
// REVOKE INVITATION
// -----------------------------------------------------

export async function revokeInvitationController(
    req: Request,
    res: Response,
  ): Promise<void> {
    const validation = invitationIdSchema.safeParse(
      req.params.invitationId,
    );
  
    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid invitation ID.",
      });
      return;
    }
  
    try {
      const result = await cancelInvitation(
        validation.data,
        req.authUser!.id,
      );
  
      res.status(200).json(result);
    } catch (error) {
      sendInvitationError(res, error);
    }
  }

// -----------------------------------------------------
// ACCEPT INVITATION
// -----------------------------------------------------

export async function acceptInvitationController(
  req: Request,
  res: Response,
): Promise<void> {
  const validation = acceptInvitationSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid invitation acceptance information.",
      errors: validation.error.issues,
    });
    return;
  }

  try {
    const result = await acceptInvitation(validation.data);
    res.status(201).json(result);
  } catch (error) {
    sendInvitationError(res, error);
  }
}
