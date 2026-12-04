import type { Request, Response } from "express";

import * as service from "../services/product-variant-attribute-value.service.js";

import {
  productVariantIdSchema,
  productVariantAttributeParamsSchema,
  upsertProductVariantAttributeValueSchema,
} from "../validators/product-variant-attribute-value.validator.js";

function handleError(res: Response, error: unknown) {
  if (error instanceof Error) {
    switch (error.message) {
      case "PRODUCT_VARIANT_NOT_FOUND":
        return res.status(404).json({
          success: false,
          message: "Product variant not found or inactive.",
        });

      case "ATTRIBUTE_DEFINITION_NOT_FOUND":
        return res.status(404).json({
          success: false,
          message: "Attribute definition not found or archived.",
        });

      case "ATTRIBUTE_CATEGORY_MISMATCH":
        return res.status(400).json({
          success: false,
          message:
            "This attribute does not belong to the product variant's category.",
        });

      case "INVALID_ATTRIBUTE_NUMBER":
        return res.status(400).json({
          success: false,
          message: "The attribute value must be a valid number.",
        });

      case "INVALID_ATTRIBUTE_BOOLEAN":
        return res.status(400).json({
          success: false,
          message: "The attribute value must be true or false.",
        });

      case "INVALID_ATTRIBUTE_DATE":
        return res.status(400).json({
          success: false,
          message: "The attribute value must be a valid date in YYYY-MM-DD format.",
        });

      case "ATTRIBUTE_VALUE_NOT_FOUND":
        return res.status(404).json({
          success: false,
          message: "Attribute value not found.",
        });

      case "ATTRIBUTE_VALUE_REFERENCE_INVALID":
        return res.status(400).json({
          success: false,
          message: "The product variant or attribute definition is invalid.",
        });
    }
  }

  console.error("Product variant attribute value error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

export async function listProductVariantAttributeValuesController(
  req: Request,
  res: Response
) {
  const parsed = productVariantIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid product variant ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.listByVariant(parsed.data.variantId);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function saveProductVariantAttributeValueController(
  req: Request,
  res: Response
) {
  const params = productVariantAttributeParamsSchema.safeParse(req.params);

  const body = upsertProductVariantAttributeValueSchema.safeParse(req.body);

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
    const data = await service.saveValue(
      params.data.variantId,
      params.data.attributeDefinitionId,
      body.data
    );

    return res.status(200).json({
      success: true,
      message: "Product variant attribute value saved successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function deleteProductVariantAttributeValueController(
  req: Request,
  res: Response
) {
  const parsed = productVariantAttributeParamsSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid request parameters.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.removeValue(
      parsed.data.variantId,
      parsed.data.attributeDefinitionId
    );

    return res.status(200).json({
      success: true,
      message: "Product variant attribute value removed successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}