import { Router } from "express";

import {
  listVariantUnitsController,
  createVariantUnitController,
  updateVariantUnitController,
  removeVariantUnitController,
  setBaseUnitController,
} from "../controllers/product-variant-unit.controller.js";

const router = Router();

router.get(
  "/variants/:variantId",
  listVariantUnitsController
);

router.post(
  "/variants/:variantId",
  createVariantUnitController
);

router.patch(
  "/variants/:variantId/base-unit",
  setBaseUnitController
);

router.patch(
  "/variants/:variantId/units/:unitId",
  updateVariantUnitController
);

router.delete(
  "/variants/:variantId/units/:unitId",
  removeVariantUnitController
);

export default router;