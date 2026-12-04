import { Router } from "express";

import {
  createDepartmentController,
  listDepartmentsController,
  getDepartmentController,
  updateDepartmentController,
  activateDepartmentController,
  deactivateDepartmentController,
  archiveDepartmentController,
  listArchivedDepartmentsController,
  restoreDepartmentController,
} from "../controllers/department.controller.js";

const router = Router();

router.post("/", createDepartmentController);

router.get("/archived", listArchivedDepartmentsController);

router.get("/", listDepartmentsController);

router.get("/:id", getDepartmentController);

router.patch("/:id", updateDepartmentController);

router.patch("/:id/activate", activateDepartmentController);

router.patch("/:id/deactivate", deactivateDepartmentController);

router.delete("/:id", archiveDepartmentController);

router.patch("/:id/restore", restoreDepartmentController);

export default router;