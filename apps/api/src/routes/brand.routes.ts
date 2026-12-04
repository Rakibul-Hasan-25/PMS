import { Router } from "express";

import {
  createBrandController,
  listBrandsController,
  getBrandController,
  updateBrandController,
  activateBrandController,
  deactivateBrandController,
  archiveBrandController,
  listArchivedBrandsController,
  restoreBrandController,
} from "../controllers/brand.controller.js";

const router = Router();

router.post("/", createBrandController);

router.get("/archived", listArchivedBrandsController);
router.get("/", listBrandsController);

router.get("/:id", getBrandController);
router.patch("/:id", updateBrandController);

router.patch("/:id/activate", activateBrandController);
router.patch("/:id/deactivate", deactivateBrandController);

router.delete("/:id", archiveBrandController);
router.patch("/:id/restore", restoreBrandController);

export default router;