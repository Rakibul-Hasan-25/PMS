import type { Request, Response } from "express";
import * as service from "../services/brand.service.js";

import {
  createBrandSchema,
  updateBrandSchema,
  brandIdSchema,
  brandListQuerySchema,
  archivedBrandQuerySchema,
} from "../validators/brand.validator.js";

function handleError(res: Response, error: unknown) {
  if (error instanceof Error) {
    if (error.message === "BRAND_NAME_EXISTS") {
      return res.status(409).json({
        success: false,
        message: "A brand with this name already exists.",
      });
    }

    if (error.message === "BRAND_IN_USE") {
      return res.status(409).json({
        success: false,
        message: "This brand is referenced by another record and cannot be removed.",
      });
    }
  }

  console.error("Brand controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

export async function createBrandController(
  req: Request,
  res: Response
) {
  const parsed = createBrandSchema.safeParse(req.body);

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
      message: "Brand created successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listBrandsController(
  req: Request,
  res: Response
) {
  const parsed = brandListQuerySchema.safeParse(req.query);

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
      query.status,
      query.page,
      query.limit,
      query.product_type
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

export async function getBrandController(
  req: Request,
  res: Response
) {
  const parsed = brandIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid brand ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.getById(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Brand not found.",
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

export async function updateBrandController(
  req: Request,
  res: Response
) {
  const id = brandIdSchema.safeParse(req.params);
  const body = updateBrandSchema.safeParse(req.body);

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
        message: "Brand not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Brand updated successfully.",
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
  const parsed = brandIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid brand ID.",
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
        message: "Brand not found or already has the requested status.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Brand ${active ? "activated" : "deactivated"} successfully.`,
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export const activateBrandController = (
  req: Request,
  res: Response
) => changeStatus(req, res, true);

export const deactivateBrandController = (
  req: Request,
  res: Response
) => changeStatus(req, res, false);

export async function archiveBrandController(
  req: Request,
  res: Response
) {
  const parsed = brandIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid brand ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.archive(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Brand not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Brand archived successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listArchivedBrandsController(
  req: Request,
  res: Response
) {
  const parsed = archivedBrandQuerySchema.safeParse(req.query);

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

export async function restoreBrandController(
  req: Request,
  res: Response
) {
  const parsed = brandIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid brand ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.restore(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Archived brand not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Brand restored successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}
