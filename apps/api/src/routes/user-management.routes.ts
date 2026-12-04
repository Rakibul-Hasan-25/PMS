
import { Router } from "express";

import { authenticate } from "../middleware/auth.middleware.js";
import { requireOwner } from "../middleware/require-owner.js";

import {
  listUsersController,
  getUserController,
  suspendUserController,
  reactivateUserController,
  changeUserRoleController
} from "../controllers/user-management.controller.js";

const router = Router();

// Every user-management endpoint requires authentication
// and Owner authorization.
router.use(authenticate);
router.use(requireOwner);

// GET /api/users
router.get("/", listUsersController);

// GET /api/users/:userId
router.get("/:userId", getUserController);

// PATCH /api/users/:userId/suspend
router.patch("/:userId/suspend", suspendUserController);

// PATCH /api/users/:userId/reactivate
router.patch("/:userId/reactivate", reactivateUserController);

// PATCH /api/users/:userId/role
router.patch("/:userId/role", changeUserRoleController);
export default router;
