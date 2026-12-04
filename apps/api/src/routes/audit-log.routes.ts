
import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { requireOwner } from "../middleware/require-owner.js";
import { requirePermission } from "../middleware/require-permission.js";

import {
  getAuditHistory,
  listAuditLogsController,
} from "../controllers/audit-log.controller.js";

const router = Router();

// General audit-log access is restricted to the Owner.
router.get(
  "/",
  authenticate,
  requireOwner,
  listAuditLogsController
);

// Medicine history requires the specific permission.
router.get(
  "/medicines/:recordId",
  authenticate,
  requirePermission("medicine.history.view"),
  getAuditHistory
);

export default router;
