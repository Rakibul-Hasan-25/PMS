
import type { RequestHandler } from "express";
import { checkPermission } from "../services/rbac.service.js";

export function requirePermission(
  permissionCode: string
): RequestHandler {
  return async (req, res, next) => {
    try {
      // Authentication middleware must run first.
      if (!req.authUser) {
        res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
        return;
      }

      const result = await checkPermission(
        req.authUser.id,
        permissionCode
      );

      if (!result.allowed) {
        res.status(403).json({
          success: false,
          message: "You do not have permission to perform this action.",
          permission: permissionCode,
        });
        return;
      }

      next();
    } catch (error) {
      console.error("Authorization middleware error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to verify authorization.",
      });
    }
  };
}
