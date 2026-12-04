import type { Request, Response } from "express";
import * as service from "../services/product.service.js";

import {
  addProductVariantSchema,
  createProductSchema,
  productIdSchema,
  productListQuerySchema,
  updateProductSchema,
} from "../validators/product.validator.js";

function handleError(res: Response, error: unknown): void {
  if (error instanceof service.ProductServiceError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
    return;
  }

  console.error("Product controller error:", error);

  res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

function parseId(req: Request, res: Response): string | null {
  const parsed = productIdSchema.safeParse({
    id: req.params.id,
  });

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid product ID.",
      errors: parsed.error.issues,
    });

    return null;
  }

  return parsed.data.id;
}

export async function createProductController(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = createProductSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: parsed.error.issues,
    });
    return;
  }

  try {
    const data = await service.create(parsed.data);

    res.status(201).json({
      success: true,
      message: "Product created successfully.",
      data,
    });
  } catch (error: unknown) {
    handleError(res, error);
  }
}

export async function addProductVariantController(
  req: Request,
  res: Response,
): Promise<void> {
  const id = parseId(req, res);
  if (!id) return;

  const parsed = addProductVariantSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: parsed.error.issues,
    });
    return;
  }

  try {
    const data = await service.addVariant(id, parsed.data);

    res.status(201).json({
      success: true,
      message: "Product variant added successfully.",
      data,
    });
  } catch (error: unknown) {
    handleError(res, error);
  }
}

export async function listProductsController(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = productListQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: parsed.error.issues,
    });
    return;
  }

  try {
    const result = await service.list(parsed.data);

    res.status(200).json({
      success: true,
      data: result.data,
      pagination: {
        page: parsed.data.page,
        limit: parsed.data.limit,
        total: result.total,
        totalPages: Math.ceil(
          result.total / parsed.data.limit,
        ),
      },
    });
  } catch (error: unknown) {
    handleError(res, error);
  }
}

export async function listArchivedProductsController(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = productListQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: parsed.error.issues,
    });
    return;
  }

  try {
    const result = await service.listArchived(
      parsed.data.search,
      parsed.data.page,
      parsed.data.limit,
    );

    res.status(200).json({
      success: true,
      data: result.data,
      pagination: {
        page: parsed.data.page,
        limit: parsed.data.limit,
        total: result.total,
        totalPages: Math.ceil(
          result.total / parsed.data.limit,
        ),
      },
    });
  } catch (error: unknown) {
    handleError(res, error);
  }
}

export async function getProductController(
  req: Request,
  res: Response,
): Promise<void> {
  const id = parseId(req, res);
  if (!id) return;

  try {
    const data = await service.getById(id);

    res.status(200).json({
      success: true,
      data,
    });
  } catch (error: unknown) {
    handleError(res, error);
  }
}

export async function updateProductController(
  req: Request,
  res: Response,
): Promise<void> {
  const id = parseId(req, res);
  if (!id) return;

  const parsed = updateProductSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: parsed.error.issues,
    });
    return;
  }

  try {
    const data = await service.update(id, parsed.data);

    res.status(200).json({
      success: true,
      message: "Product updated successfully.",
      data,
    });
  } catch (error: unknown) {
    handleError(res, error);
  }
}

async function changeStatus(
  req: Request,
  res: Response,
  active: boolean,
): Promise<void> {
  const id = parseId(req, res);
  if (!id) return;

  try {
    const data = active
      ? await service.activate(id)
      : await service.deactivate(id);

    res.status(200).json({
      success: true,
      message: `Product ${active ? "activated" : "deactivated"} successfully.`,
      data,
    });
  } catch (error: unknown) {
    handleError(res, error);
  }
}

export function activateProductController(
  req: Request,
  res: Response,
): Promise<void> {
  return changeStatus(req, res, true);
}

export function deactivateProductController(
  req: Request,
  res: Response,
): Promise<void> {
  return changeStatus(req, res, false);
}

export async function archiveProductController(
  req: Request,
  res: Response,
): Promise<void> {
  const id = parseId(req, res);
  if (!id) return;

  try {
    const data = await service.archive(id);

    res.status(200).json({
      success: true,
      message: "Product archived successfully.",
      data,
    });
  } catch (error: unknown) {
    handleError(res, error);
  }
}

export async function restoreProductController(
  req: Request,
  res: Response,
): Promise<void> {
  const id = parseId(req, res);
  if (!id) return;

  try {
    const data = await service.restore(id);

    res.status(200).json({
      success: true,
      message: "Product restored successfully.",
      data,
    });
  } catch (error: unknown) {
    handleError(res, error);
  }
}