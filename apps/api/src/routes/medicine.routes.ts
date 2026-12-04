
import { Router } from "express";

import {
  createMedicineController,
  getMedicinesController,
  getMedicineByIdController,
  updateMedicineController,
  activateMedicineController,
  deactivateMedicineController,
  deleteMedicineController,
  getDeletedMedicinesController,
  restoreMedicineController,
} from "../controllers/medicine.controller.js";

const router = Router();

// Register a medicine.
router.post("/", createMedicineController);

// List and search medicines.
router.get("/", getMedicinesController);

// List deleted medicines.
router.get("/deleted", getDeletedMedicinesController);

// Get one medicine.
router.get("/:id", getMedicineByIdController);

// Update a medicine.
router.patch("/:id", updateMedicineController);

// Activate a medicine.
router.patch("/:id/activate", activateMedicineController);

// Deactivate a medicine.
router.patch("/:id/deactivate", deactivateMedicineController);

// Soft-delete a medicine.
router.delete("/:id", deleteMedicineController);

// Restore a deleted medicine.
router.patch("/:id/restore", restoreMedicineController);

export default router;
