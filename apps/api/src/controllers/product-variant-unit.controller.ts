import type { Request, Response } from "express";
import * as service from "../services/product-variant-unit.service.js";

import {
  variantIdSchema,
  variantUnitParamsSchema,
  createProductVariantUnitSchema,
  updateProductVariantUnitSchema,
  setBaseUnitSchema,
} from "../validators/product-variant-unit.validator.js";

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
    UNIT_NOT_FOUND: {
      status: 404,
      message: "Active unit not found.",
    },
    VARIANT_UNIT_NOT_FOUND: {
      status: 404,
      message: "This unit is not configured for the variant.",
    },
    BASE_UNIT_ALREADY_SET: {
      status: 409,
      message:
        "A base unit is already assigned. Changing it requires recalculating all conversion factors.",
    },
    BASE_UNIT_FACTOR_MUST_BE_ONE: {
      status: 400,
      message: "The base unit must have a conversion factor of 1.",
    },
    UNIT_USAGE_REQUIRED: {
      status: 400,
      message:
        "A unit must be enabled for purchase, sale, or both.",
    },
    BASE_UNIT_CANNOT_BE_REMOVED: {
      status: 409,
      message:
        "The base unit cannot be removed while it is assigned to this variant.",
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
        message: "This unit is already configured for this variant.",
      });
    }

    if (error.code === "23503") {
      return res.status(409).json({
        success: false,
        message:
          "This unit is referenced by another record and cannot be removed.",
      });
    }

    if (error.code === "23514") {
      return res.status(400).json({
        success: false,
        message: "The unit configuration violates a database constraint.",
      });
    }
  }

  console.error("Product variant unit error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

export async function listVariantUnitsController(
  req: Request,
  res: Response
) {
  const parsed = variantIdSchema.safeParse(req.params);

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

export async function createVariantUnitController(
  req: Request,
  res: Response
) {
  const params = variantIdSchema.safeParse(req.params);
  const body = createProductVariantUnitSchema.safeParse(req.body);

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
      message: "Unit configured for product variant.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function updateVariantUnitController(
  req: Request,
  res: Response
) {
  const params = variantUnitParamsSchema.safeParse(req.params);
  const body = updateProductVariantUnitSchema.safeParse(req.body);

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
      params.data.variantId,
      params.data.unitId,
      body.data
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Configured unit not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Variant unit updated successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function removeVariantUnitController(
  req: Request,
  res: Response
) {
  const params = variantUnitParamsSchema.safeParse(req.params);

  if (!params.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid route parameters.",
      errors: params.error.issues,
    });
  }

  try {
    await service.remove(
      params.data.variantId,
      params.data.unitId
    );

    return res.status(200).json({
      success: true,
      message: "Unit removed from product variant.",
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function setBaseUnitController(
  req: Request,
  res: Response
) {
  const params = variantIdSchema.safeParse(req.params);
  const body = setBaseUnitSchema.safeParse(req.body);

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
    const data = await service.setBase(
      params.data.variantId,
      body.data.unit_id
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Configured unit not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Base unit assigned successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}