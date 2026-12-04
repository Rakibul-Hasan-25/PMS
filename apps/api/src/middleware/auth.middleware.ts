
import type { Request, Response, NextFunction } from "express";
import { fromNodeHeaders } from "better-auth/node";

import { auth } from "../config/auth.js";
import { findUserAccountStatus } from "../repositories/user-management.repository.js";

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const accountStatus = await findUserAccountStatus(
      session.user.id
    );

    if (accountStatus === "SUSPENDED") {
      res.status(403).json({
        success: false,
        message: "Your account has been suspended. Contact the pharmacy owner.",
      });
      return;
    }

    req.authUser = {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
    };

    req.authSession = {
      id: session.session.id,
      expiresAt: session.session.expiresAt,
    };

    next();
  } catch (error) {
    console.error("Authentication middleware error:", error);

    res.status(500).json({
      success: false,
      message: "Authentication could not be verified.",
    });
  }
}
