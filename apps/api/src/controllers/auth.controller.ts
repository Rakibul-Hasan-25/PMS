
import type { Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../config/auth.js";

export async function getCurrentUser(
  req: Request,
  res: Response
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

    res.status(200).json({
      success: true,
      user: session.user,
      session: {
        id: session.session.id,
        expiresAt: session.session.expiresAt,
      },
    });
  } catch (error) {
    console.error("Failed to retrieve authenticated user:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve authenticated user.",
    });
  }
}
