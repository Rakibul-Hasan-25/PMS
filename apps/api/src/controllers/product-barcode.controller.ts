import type { Request, Response } from "express";
import * as service from "../services/product-barcode.service.js";

import {
  variantBarcodeParamsSchema,
  barcodeIdParamsSchema,
  createProductBarcodeSchema,
  updateProductBarcodeSchema,
  barcodeLookupParamsSchema,
} from "../validators/product-barcode.validator.js";

function handleError(res: Response, error: unknown) {
  const message =
    error instanceof Error ? error.message : "";

  const knownErrors: Record<
    string,
    { status: number; message: string }
  > = {
    VARIANT_NOT_FOUND: {
      status: 404,
      message: "Active product variant not found.",
    },
    BARCODE_NOT_FOUND: {
      status: 404,
      message: "Barcode not found.",
    },
  };

  const known = knownErrors[message];

  if (known) {
    return res.status(known.status).json({
      success: false,
      message: known.message,
    });
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error
  ) {
    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message:
          "This barcode value is already assigned to another active product barcode.",
      });
    }

    if (error.code === "23503") {
      return res.status(409).json({
        success: false,
        message:
          "This barcode is referenced by another record and cannot be changed or removed.",
      });
    }

    if (error.code === "23514") {
      return res.status(400).json({
        success: false,
        message: "Barcode data violates a database constraint.",
      });
    }
  }

  console.error("Product barcode controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

export async function listVariantBarcodesController(
  req: Request,
  res: Response
) {
  const parsed = variantBarcodeParamsSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid product variant ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.list(parsed.data.variantId);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function createProductBarcodeController(
  req: Request,
  res: Response
) {
  const params = variantBarcodeParamsSchema.safeParse(req.params);
  const body = createProductBarcodeSchema.safeParse(req.body);

  if (!params.success || !body.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: [
        ...(params.success ? [] : params.error.issues),
        ...(body.success ? [] : body.error.issues),
      ],
    });
  }

  try {
    const data = await service.create(
      params.data.variantId,
      body.data
    );

    return res.status(201).json({
      success: true,
      message: "Barcode created successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function updateProductBarcodeController(
  req: Request,
  res: Response
) {
  const params = barcodeIdParamsSchema.safeParse(req.params);
  const body = updateProductBarcodeSchema.safeParse(req.body);

  if (!params.success || !body.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: [
        ...(params.success ? [] : params.error.issues),
        ...(body.success ? [] : body.error.issues),
      ],
    });
  }

  try {
    const data = await service.update(
      params.data.barcodeId,
      body.data
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Barcode not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Barcode updated successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function setPrimaryBarcodeController(
  req: Request,
  res: Response
) {
  const parsed = barcodeIdParamsSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid barcode ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.setPrimary(
      parsed.data.barcodeId
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Active barcode not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Primary barcode updated successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function archiveProductBarcodeController(
  req: Request,
  res: Response
) {
  const parsed = barcodeIdParamsSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid barcode ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.archive(
      parsed.data.barcodeId
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Barcode not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Barcode archived successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function lookupProductBarcodeController(
  req: Request,
  res: Response
) {
  const parsed = barcodeLookupParamsSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid barcode value.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.lookup(
      parsed.data.barcodeValue
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "No active product was found for this barcode.",
      });
    }

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}