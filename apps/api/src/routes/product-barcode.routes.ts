import { Router } from "express";

import {
  listVariantBarcodesController,
  createProductBarcodeController,
  updateProductBarcodeController,
  setPrimaryBarcodeController,
  archiveProductBarcodeController,
  lookupProductBarcodeController,
} from "../controllers/product-barcode.controller.js";

const router = Router();

// POS barcode lookup
router.get(
  "/lookup/:barcodeValue",
  lookupProductBarcodeController
);

// Variant barcode management
router.get(
  "/variants/:variantId",
  listVariantBarcodesController
);

router.post(
  "/variants/:variantId",
  createProductBarcodeController
);

// Individual barcode management
router.patch(
  "/:barcodeId/primary",
  setPrimaryBarcodeController
);

router.patch(
  "/:barcodeId",
  updateProductBarcodeController
);

router.delete(
  "/:barcodeId",
  archiveProductBarcodeController
);

export default router;