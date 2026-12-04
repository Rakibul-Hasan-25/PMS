import { Router } from "express";

import {
  createUnitController,
  listUnitsController,
  getUnitController,
  updateUnitController,
  activateUnitController,
  deactivateUnitController,
  archiveUnitController,
  listArchivedUnitsController,
  restoreUnitController,
} from "../controllers/unit.controller.js";

const router = Router();

router.post("/", createUnitController);

router.get("/archived", listArchivedUnitsController);
router.get("/", listUnitsController);

router.get("/:id", getUnitController);
router.patch("/:id", updateUnitController);

router.patch("/:id/activate", activateUnitController);
router.patch("/:id/deactivate", deactivateUnitController);

router.delete("/:id", archiveUnitController);
router.patch("/:id/restore", restoreUnitController);

export default router;