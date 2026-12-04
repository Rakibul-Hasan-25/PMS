
import type { Request, Response } from "express";

import * as medicineService from "../services/medicine.service.js";

import {
  createMedicineSchema,
  updateMedicineSchema,
  medicineQuerySchema,
  medicineIdSchema,
} from "../validators/medicine.validator.js";

function handleError(res: Response, error: unknown): void {
  if (error instanceof medicineService.MedicineServiceError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
    return;
  }

  const databaseError = error as {
    code?: string;
    constraint?: string;
  };

  if (databaseError?.code === "23505") {
    const constraint = databaseError.constraint ?? "";

    let message = "A medicine with this unique value already exists.";

    if (constraint.includes("barcode")) {
      message = "This barcode is already registered.";
    } else if (constraint.includes("product_code")) {
      message = "This product code is already registered.";
    }

    res.status(409).json({
      success: false,
      message,
    });
    return;
  }

  if (databaseError?.code === "23514") {
    res.status(400).json({
      success: false,
      message: "Medicine data violates a database constraint.",
    });
    return;
  }

  if (databaseError?.code === "22P02") {
    res.status(400).json({
      success: false,
      message: "Invalid data format.",
    });
    return;
  }
  if (databaseError?.code === "23503") {
    res.status(400).json({
      success: false,
      message:
        "One or more selected master records are invalid or cannot be used.",
    });
    return;
  }
  console.error("Medicine controller error:", error);

  res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

function validateId(
  req: Request,
  res: Response
): string | null {
  const result = medicineIdSchema.safeParse({
    id: req.params.id,
  });

  if (!result.success) {
    res.status(400).json({
      success: false,
      message: "Invalid medicine ID.",
      errors: result.error.issues,
    });

    return null;
  }

  return result.data.id;
}

/**
 * POST /api/medicines
 */
export async function createMedicineController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const validation = createMedicineSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors: validation.error.issues,
      });
      return;
    }

    const medicine = await medicineService.createMedicine(
      validation.data
    );

    res.status(201).json({
      success: true,
      message: "Medicine registered successfully.",
      data: medicine,
    });
  } catch (error) {
    handleError(res, error);
  }
}

/**
 * GET /api/medicines
 */
export async function getMedicinesController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const validation = medicineQuerySchema.safeParse(req.query);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid query parameters.",
        errors: validation.error.issues,
      });
      return;
    }

    const result = await medicineService.getMedicines(
      validation.data
    );

    res.status(200).json({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  } catch (error) {
    handleError(res, error);
  }
}

/**
 * GET /api/medicines/deleted
 */
export async function getDeletedMedicinesController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const validation = medicineQuerySchema.safeParse({
      search: req.query.search,
      page: req.query.page,
      limit: req.query.limit,
    });

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid query parameters.",
        errors: validation.error.issues,
      });
      return;
    }

    const result = await medicineService.getDeletedMedicines(
      validation.data.search,
      validation.data.page,
      validation.data.limit
    );

    res.status(200).json({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  } catch (error) {
    handleError(res, error);
  }
}

/**
 * GET /api/medicines/:id
 */
export async function getMedicineByIdController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const id = validateId(req, res);
    if (!id) return;

    const medicine = await medicineService.getMedicineById(id);

    res.status(200).json({
      success: true,
      data: medicine,
    });
  } catch (error) {
    handleError(res, error);
  }
}

/**
 * PATCH /api/medicines/:id
 */
export async function updateMedicineController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const id = validateId(req, res);
    if (!id) return;

    const validation = updateMedicineSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors: validation.error.issues,
      });
      return;
    }

    const medicine = await medicineService.updateMedicine(
      id,
      validation.data
    );

    res.status(200).json({
      success: true,
      message: "Medicine updated successfully.",
      data: medicine,
    });
  } catch (error) {
    handleError(res, error);
  }
}

/**
 * PATCH /api/medicines/:id/activate
 */
export async function activateMedicineController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const id = validateId(req, res);
    if (!id) return;

    const medicine = await medicineService.activateMedicine(id);

    res.status(200).json({
      success: true,
      message: "Medicine activated successfully.",
      data: medicine,
    });
  } catch (error) {
    handleError(res, error);
  }
}

/**
 * PATCH /api/medicines/:id/deactivate
 */
export async function deactivateMedicineController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const id = validateId(req, res);
    if (!id) return;

    const medicine = await medicineService.deactivateMedicine(id);

    res.status(200).json({
      success: true,
      message: "Medicine deactivated successfully.",
      data: medicine,
    });
  } catch (error) {
    handleError(res, error);
  }
}

/**
 * DELETE /api/medicines/:id
 */
export async function deleteMedicineController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const id = validateId(req, res);
    if (!id) return;

    const medicine = await medicineService.deleteMedicine(id);

    res.status(200).json({
      success: true,
      message: "Medicine deleted successfully.",
      data: medicine,
    });
  } catch (error) {
    handleError(res, error);
  }
}

/**
 * PATCH /api/medicines/:id/restore
 */
export async function restoreMedicineController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const id = validateId(req, res);
    if (!id) return;

    const medicine = await medicineService.restoreMedicine(id);

    res.status(200).json({
      success: true,
      message: "Medicine restored successfully.",
      data: medicine,
    });
  } catch (error) {
    handleError(res, error);
  }
}
