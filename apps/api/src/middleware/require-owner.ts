
import type { RequestHandler } from "express";
import { findUserRoleWithDetails } from "../repositories/rbac.repository.js";

export const requireOwner: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!req.authUser) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const userRole = await findUserRoleWithDetails(
      req.authUser.id
    );

    if (!userRole || !userRole.role.is_owner) {
      res.status(403).json({
        success: false,
        message: "Only the pharmacy owner can perform this action.",
      });
      return;
    }

    next();
  } catch (error) {
    console.error("Owner authorization error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to verify owner authorization.",
    });
  }
};
