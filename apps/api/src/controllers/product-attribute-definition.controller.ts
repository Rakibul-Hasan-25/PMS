import type { Request, Response } from "express";
import * as service from "../services/product-attribute-definition.service.js";

import {
  createProductAttributeDefinitionSchema,
  updateProductAttributeDefinitionSchema,
  productAttributeDefinitionIdSchema,
  productAttributeDefinitionListQuerySchema,
  archivedProductAttributeDefinitionQuerySchema,
} from "../validators/product-attribute-definition.validator.js";

function handleError(res: Response, error: unknown) {
  if (error instanceof Error) {
    if (error.message === "PRODUCT_ATTRIBUTE_NAME_EXISTS") {
      return res.status(409).json({
        success: false,
        message: "An attribute with this name already exists in this scope.",
      });
    }

    if (error.message === "PRODUCT_ATTRIBUTE_CATEGORY_NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "The selected category does not exist or is inactive.",
      });
    }

    if (error.message === "PRODUCT_ATTRIBUTE_IN_USE") {
      return res.status(409).json({
        success: false,
        message: "This attribute is referenced by another record.",
      });
    }
  }

  console.error("Product attribute definition controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

export async function createProductAttributeDefinitionController(
  req: Request,
  res: Response
) {
  const parsed = createProductAttributeDefinitionSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.create(parsed.data);

    return res.status(201).json({
      success: true,
      message: "Product attribute definition created successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listProductAttributeDefinitionsController(
  req: Request,
  res: Response
) {
  const parsed = productAttributeDefinitionListQuerySchema.safeParse(
    req.query
  );

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: parsed.error.issues,
    });
  }

  try {
    const result = await service.list(
      parsed.data.search,
      parsed.data.scope,
      parsed.data.category_id,
      parsed.data.page,
      parsed.data.limit
    );

    return res.status(200).json({
      success: true,
      data: result.data,
      pagination: {
        page: parsed.data.page,
        limit: parsed.data.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / parsed.data.limit),
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getProductAttributeDefinitionController(
  req: Request,
  res: Response
) {
  const parsed = productAttributeDefinitionIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid attribute definition ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.getById(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Product attribute definition not found.",
      });
    }

    return res.status(200).json({ success: true, data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function updateProductAttributeDefinitionController(
  req: Request,
  res: Response
) {
  const id = productAttributeDefinitionIdSchema.safeParse(req.params);
  const body = updateProductAttributeDefinitionSchema.safeParse(req.body);

  if (!id.success || !body.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: [
        ...(id.success ? [] : id.error.issues),
        ...(body.success ? [] : body.error.issues),
      ],
    });
  }

  try {
    const data = await service.update(id.data.id, body.data);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Product attribute definition not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product attribute definition updated successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function archiveProductAttributeDefinitionController(
  req: Request,
  res: Response
) {
  const parsed = productAttributeDefinitionIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid attribute definition ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.archive(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Product attribute definition not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product attribute definition archived successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listArchivedProductAttributeDefinitionsController(
  req: Request,
  res: Response
) {
  const parsed = archivedProductAttributeDefinitionQuerySchema.safeParse(
    req.query
  );

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: parsed.error.issues,
    });
  }

  try {
    const result = await service.listArchived(
      parsed.data.search,
      parsed.data.page,
      parsed.data.limit
    );

    return res.status(200).json({
      success: true,
      data: result.data,
      pagination: {
        page: parsed.data.page,
        limit: parsed.data.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / parsed.data.limit),
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function restoreProductAttributeDefinitionController(
  req: Request,
  res: Response
) {
  const parsed = productAttributeDefinitionIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid attribute definition ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.restore(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Archived product attribute definition not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product attribute definition restored successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}