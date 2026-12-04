
import { Router } from "express";

import {
  createManufacturerController,
  getActiveManufacturersController,
  getManufacturerByIdController,
  updateManufacturerController,
  deactivateManufacturerController,
  activateManufacturerController,
  deleteManufacturerController,
  getDeletedManufacturersController,
  restoreManufacturerController,
} from "../controllers/manufacturer.controller.js";

const router = Router();

router.post("/", createManufacturerController);

// Keep this before /:id
router.get("/deleted", getDeletedManufacturersController);

router.get("/", getActiveManufacturersController);

router.get("/:id", getManufacturerByIdController);

router.patch("/:id", updateManufacturerController);

router.patch("/:id/activate", activateManufacturerController);

router.patch("/:id/deactivate", deactivateManufacturerController);

router.delete("/:id", deleteManufacturerController);

router.patch("/:id/restore", restoreManufacturerController);

export default router;
