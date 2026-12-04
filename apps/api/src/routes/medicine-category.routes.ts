
import { Router } from "express";

import {
  createMedicineCategoryController,
  getActiveMedicineCategoriesController,
  getMedicineCategoryByIdController,
  updateMedicineCategoryController,
  deactivateMedicineCategoryController,
  activateMedicineCategoryController,
  deleteMedicineCategoryController,
  getDeletedMedicineCategoriesController,
  restoreMedicineCategoryController,
} from "../controllers/medicine-category.controller.js";

const router = Router();

router.post("/", createMedicineCategoryController);

// Keep /deleted before /:id
router.get("/deleted", getDeletedMedicineCategoriesController);

router.get("/", getActiveMedicineCategoriesController);

router.get("/:id", getMedicineCategoryByIdController);

router.patch("/:id", updateMedicineCategoryController);

router.patch("/:id/activate", activateMedicineCategoryController);

router.patch("/:id/deactivate", deactivateMedicineCategoryController);

router.delete("/:id", deleteMedicineCategoryController);

router.patch("/:id/restore", restoreMedicineCategoryController);

export default router;
