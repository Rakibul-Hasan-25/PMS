import { Router } from "express";

import {
  createProductAttributeDefinitionController,
  listProductAttributeDefinitionsController,
  getProductAttributeDefinitionController,
  updateProductAttributeDefinitionController,
  archiveProductAttributeDefinitionController,
  listArchivedProductAttributeDefinitionsController,
  restoreProductAttributeDefinitionController,
} from "../controllers/product-attribute-definition.controller.js";

const router = Router();

router.post("/", createProductAttributeDefinitionController);

router.get(
  "/archived",
  listArchivedProductAttributeDefinitionsController
);

router.get("/", listProductAttributeDefinitionsController);

router.get("/:id", getProductAttributeDefinitionController);

router.patch("/:id", updateProductAttributeDefinitionController);

router.delete("/:id", archiveProductAttributeDefinitionController);

router.patch(
  "/:id/restore",
  restoreProductAttributeDefinitionController
);

export default router;