
import type { Request, Response } from "express";

import * as medicineCategoryService from "../services/medicine-category.service.js";

import {
  createMedicineCategorySchema,
  updateMedicineCategorySchema,
  medicineCategoryIdSchema,
  medicineCategoryListQuerySchema,
} from "../validators/medicine-category.validator.js";

function handleControllerError(res: Response, error: unknown) {
  if (
    error instanceof Error &&
    error.message === "MEDICINE_CATEGORY_ALREADY_EXISTS"
  ) {
    return res.status(409).json({
      success: false,
      message: "This medicine category already exists.",
    });
  }

  console.error("Medicine category controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

// CREATE
export async function createMedicineCategoryController(
  req: Request,
  res: Response
) {
  const validation = createMedicineCategorySchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: validation.error.issues,
    });
  }

  try {
    const category = await medicineCategoryService.addMedicineCategory(
      validation.data
    );

    return res.status(201).json({
      success: true,
      message: "Medicine category created successfully.",
      data: category,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// GET ACTIVE LIST
export async function getActiveMedicineCategoriesController(
  req: Request,
  res: Response
) {
  const validation = medicineCategoryListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: validation.error.issues,
    });
  }

  try {
    const { search, page, limit } = validation.data;

    const result = await medicineCategoryService.getActiveMedicineCategories(
      search,
      page,
      limit
    );

    return res.status(200).json({
      success: true,
      data: result.data,
      pagination: {
        page,
        limit,
        total: result.total,
        totalPages: Math.ceil(result.total / limit),
      },
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// GET ONE
export async function getMedicineCategoryByIdController(
  req: Request,
  res: Response
) {
  const validation = medicineCategoryIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid medicine category ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const category = await medicineCategoryService.getMedicineCategoryById(
      validation.data.id
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Medicine category not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: category,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// UPDATE
export async function updateMedicineCategoryController(
  req: Request,
  res: Response
) {
  const idValidation = medicineCategoryIdSchema.safeParse(req.params);
  const bodyValidation = updateMedicineCategorySchema.safeParse(req.body);

  if (!idValidation.success || !bodyValidation.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: [
        ...(idValidation.success ? [] : idValidation.error.issues),
        ...(bodyValidation.success ? [] : bodyValidation.error.issues),
      ],
    });
  }

  try {
    const category = await medicineCategoryService.editMedicineCategory(
      idValidation.data.id,
      bodyValidation.data
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Medicine category not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Medicine category updated successfully.",
      data: category,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// DEACTIVATE
export async function deactivateMedicineCategoryController(
  req: Request,
  res: Response
) {
  const validation = medicineCategoryIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid medicine category ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const category = await medicineCategoryService.deactivateMedicineCategory(
      validation.data.id
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Active medicine category not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Medicine category deactivated successfully.",
      data: category,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// ACTIVATE
export async function activateMedicineCategoryController(
  req: Request,
  res: Response
) {
  const validation = medicineCategoryIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid medicine category ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const category = await medicineCategoryService.activateMedicineCategory(
      validation.data.id
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Inactive medicine category not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Medicine category activated successfully.",
      data: category,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// SOFT DELETE
export async function deleteMedicineCategoryController(
  req: Request,
  res: Response
) {
  const validation = medicineCategoryIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid medicine category ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const category = await medicineCategoryService.deleteMedicineCategory(
      validation.data.id
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Medicine category not found or already deleted.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Medicine category deleted successfully.",
      data: category,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// GET DELETED LIST
export async function getDeletedMedicineCategoriesController(
  _req: Request,
  res: Response
) {
  try {
    const categories =
      await medicineCategoryService.getDeletedMedicineCategories();

    return res.status(200).json({
      success: true,
      data: categories,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// RESTORE
export async function restoreMedicineCategoryController(
  req: Request,
  res: Response
) {
  const validation = medicineCategoryIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid medicine category ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const category = await medicineCategoryService.restoreMedicineCategory(
      validation.data.id
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Deleted medicine category not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Medicine category restored successfully.",
      data: category,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}
