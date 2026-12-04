
import { Router } from "express";

import {
  createDosageFormController,
  getActiveDosageFormsController,
  getDosageFormByIdController,
  updateDosageFormController,
  deactivateDosageFormController,
  activateDosageFormController,
  deleteDosageFormController,
  getDeletedDosageFormsController,
  restoreDosageFormController,
} from "../controllers/dosage-form.controller.js";

const router = Router();

router.post("/", createDosageFormController);

// Keep /deleted before /:id
router.get("/deleted", getDeletedDosageFormsController);

router.get("/", getActiveDosageFormsController);

router.get("/:id", getDosageFormByIdController);

router.patch("/:id", updateDosageFormController);

router.patch("/:id/activate", activateDosageFormController);

router.patch("/:id/deactivate", deactivateDosageFormController);

router.delete("/:id", deleteDosageFormController);

router.patch("/:id/restore", restoreDosageFormController);

export default router;
