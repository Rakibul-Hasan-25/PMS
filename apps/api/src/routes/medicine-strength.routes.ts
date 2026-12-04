
import { Router } from "express";

import {
  createMedicineStrengthController,
  getActiveMedicineStrengthsController,
  getMedicineStrengthByIdController,
  updateMedicineStrengthController,
  deactivateMedicineStrengthController,
  activateMedicineStrengthController,
  deleteMedicineStrengthController,
  getDeletedMedicineStrengthsController,
  restoreMedicineStrengthController,
} from "../controllers/medicine-strength.controller.js";

const router = Router();

// Create
router.post("/", createMedicineStrengthController);

// Get deleted records
// Keep this route before /:id.
router.get("/deleted", getDeletedMedicineStrengthsController);

// Get active records with search and pagination
router.get("/", getActiveMedicineStrengthsController);

// Get one record
router.get("/:id", getMedicineStrengthByIdController);

// Update
router.patch("/:id", updateMedicineStrengthController);

// Activate
router.patch("/:id/activate", activateMedicineStrengthController);

// Deactivate
router.patch("/:id/deactivate", deactivateMedicineStrengthController);

// Soft delete
router.delete("/:id", deleteMedicineStrengthController);

// Restore
router.patch("/:id/restore", restoreMedicineStrengthController);

export default router;
