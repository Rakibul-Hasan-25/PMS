
import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { requireOwner } from "../middleware/require-owner.js";

import {
  getRoles,
  getPermissions,
  getRolePermissions,
  getUserPermissionOverrides,
  createRoleController,
  updateRoleController,
  updateRolePermissionsController,
  deleteRoleController,
  setUserPermissionController,
  removeUserPermissionController,
} from "../controllers/rbac.controller.js";

const router = Router();

// All RBAC management routes require an authenticated Owner.
router.use(authenticate);
router.use(requireOwner);

// Read operations
router.get("/roles", getRoles);
router.get("/permissions", getPermissions);

router.get(
  "/roles/:roleId/permissions",
  getRolePermissions,
);

router.get(
  "/users/:userId/permissions",
  getUserPermissionOverrides,
);

// Role management
router.post("/roles", createRoleController);

router.patch(
  "/roles/:roleId",
  updateRoleController,
);

router.put(
  "/roles/:roleId/permissions",
  updateRolePermissionsController,
);

router.delete(
  "/roles/:roleId",
  deleteRoleController,
);

// Individual permission overrides
router.put(
  "/users/:userId/permissions",
  setUserPermissionController,
);

router.delete(
  "/users/:userId/permissions",
  removeUserPermissionController,
);

export default router;
