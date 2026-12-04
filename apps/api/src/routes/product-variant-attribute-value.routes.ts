import { Router } from "express";

import {
  listProductVariantAttributeValuesController,
  saveProductVariantAttributeValueController,
  deleteProductVariantAttributeValueController,
} from "../controllers/product-variant-attribute-value.controller.js";

const router = Router();

router.get(
  "/variants/:variantId",
  listProductVariantAttributeValuesController
);

router.put(
  "/variants/:variantId/:attributeDefinitionId",
  saveProductVariantAttributeValueController
);

router.delete(
  "/variants/:variantId/:attributeDefinitionId",
  deleteProductVariantAttributeValueController
);

export default router;