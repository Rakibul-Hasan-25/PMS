import { Router } from "express";

import {
  createProductCategoryController,
  listProductCategoriesController,
  getProductCategoryController,
  updateProductCategoryController,
  activateProductCategoryController,
  deactivateProductCategoryController,
  archiveProductCategoryController,
  listArchivedProductCategoriesController,
  restoreProductCategoryController,
} from "../controllers/product-category.controller.js";

const router = Router();

router.post("/", createProductCategoryController);

router.get("/archived", listArchivedProductCategoriesController);
router.get("/", listProductCategoriesController);

router.get("/:id", getProductCategoryController);
router.patch("/:id", updateProductCategoryController);

router.patch("/:id/activate", activateProductCategoryController);
router.patch("/:id/deactivate", deactivateProductCategoryController);

router.delete("/:id", archiveProductCategoryController);
router.patch("/:id/restore", restoreProductCategoryController);

export default router;