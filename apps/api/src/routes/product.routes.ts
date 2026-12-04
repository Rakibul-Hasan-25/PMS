
import { Router } from "express";

import {
  activateProductController,
  addProductVariantController,
  archiveProductController,
  createProductController,
  deactivateProductController,
  getProductController,
  listArchivedProductsController,
  listProductsController,
  restoreProductController,
  updateProductController,
} from "../controllers/product.controller.js";

const router = Router();

router.post("/", createProductController);

router.get("/archived", listArchivedProductsController);

router.get("/", listProductsController);

router.post("/:id/variants", addProductVariantController);

router.get("/:id", getProductController);

router.patch("/:id", updateProductController);

router.patch("/:id/activate", activateProductController);

router.patch("/:id/deactivate", deactivateProductController);

router.delete("/:id", archiveProductController);

router.patch("/:id/restore", restoreProductController);

export default router;
