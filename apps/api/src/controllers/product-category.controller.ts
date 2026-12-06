import type { Request, Response } from "express";
import * as service from "../services/product-category.service.js";

import {
  createProductCategorySchema,
  updateProductCategorySchema,
  productCategoryIdSchema,
  productCategoryListQuerySchema,
  archivedProductCategoryQuerySchema,
} from "../validators/product-category.validator.js";

function handleError(res: Response, error: unknown) {
  if (error instanceof Error) {
    const messages: Record<string, { status: number; message: string }> = {
      PRODUCT_CATEGORY_NAME_EXISTS: {
        status: 409,
        message: "A category with this name already exists at this level in the department.",
      },
      PRODUCT_CATEGORY_IN_USE: {
        status: 409,
        message: "This category is referenced by another record and cannot be archived.",
      },
      CATEGORY_PRODUCT_TYPE_IN_USE: { status: 409, message: "This category contains products of another type. Choose both types or move those products first." },
      PRODUCT_CATEGORY_DEPARTMENT_NOT_FOUND: {
        status: 404,
        message: "The selected department was not found.",
      },
      PRODUCT_CATEGORY_DEPARTMENT_INACTIVE: {
        status: 409,
        message: "The selected department is inactive.",
      },
      PRODUCT_CATEGORY_PARENT_NOT_FOUND: {
        status: 404,
        message: "The selected parent category was not found.",
      },
      PRODUCT_CATEGORY_PARENT_DEPARTMENT_MISMATCH: {
        status: 400,
        message: "The parent category must belong to the same department.",
      },
      PRODUCT_CATEGORY_PARENT_INACTIVE: {
        status: 409,
        message: "The parent category is inactive.",
      },
      PRODUCT_CATEGORY_CANNOT_BE_OWN_PARENT: {
        status: 400,
        message: "A category cannot be its own parent.",
      },
      PRODUCT_CATEGORY_CYCLE_NOT_ALLOWED: {
        status: 400,
        message: "This parent selection would create a category hierarchy cycle.",
      },
    };

    const knownError = messages[error.message];

    if (knownError) {
      return res.status(knownError.status).json({
        success: false,
        message: knownError.message,
      });
    }
  }

  console.error("Product category controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

export async function createProductCategoryController(
  req: Request,
  res: Response
) {
  const parsed = createProductCategorySchema.safeParse(req.body);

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
      message: "Product category created successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listProductCategoriesController(
  req: Request,
  res: Response
) {
  const parsed = productCategoryListQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: parsed.error.issues,
    });
  }

  try {
    const query = parsed.data;

    const result = await service.list(
      query.search,
      query.department_id,
      query.level,
      query.status,
      query.page,
      query.limit
    );

    return res.status(200).json({
      success: true,
      data: result.data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / query.limit),
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getProductCategoryController(
  req: Request,
  res: Response
) {
  const parsed = productCategoryIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid category ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.getById(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Product category not found.",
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

export async function updateProductCategoryController(
  req: Request,
  res: Response
) {
  const id = productCategoryIdSchema.safeParse(req.params);
  const body = updateProductCategorySchema.safeParse(req.body);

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
        message: "Product category not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product category updated successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

async function changeStatus(
  req: Request,
  res: Response,
  active: boolean
) {
  const parsed = productCategoryIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid category ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = active
      ? await service.activate(parsed.data.id)
      : await service.deactivate(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Category not found or already has the requested status.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Product category ${active ? "activated" : "deactivated"} successfully.`,
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export const activateProductCategoryController = (
  req: Request,
  res: Response
) => changeStatus(req, res, true);

export const deactivateProductCategoryController = (
  req: Request,
  res: Response
) => changeStatus(req, res, false);

export async function archiveProductCategoryController(
  req: Request,
  res: Response
) {
  const parsed = productCategoryIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid category ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.archive(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Product category not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product category archived successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listArchivedProductCategoriesController(
  req: Request,
  res: Response
) {
  const parsed = archivedProductCategoryQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: parsed.error.issues,
    });
  }

  try {
    const query = parsed.data;

    const result = await service.listArchived(
      query.search,
      query.department_id,
      query.page,
      query.limit
    );

    return res.status(200).json({
      success: true,
      data: result.data,
      pagination: {
        page: query.page,
        limit: query.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / query.limit),
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function restoreProductCategoryController(
  req: Request,
  res: Response
) {
  const parsed = productCategoryIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid category ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.restore(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Archived product category not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product category restored successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}
