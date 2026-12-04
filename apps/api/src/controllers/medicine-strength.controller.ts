
import type { Request, Response } from "express";

import * as medicineStrengthService from "../services/medicine-strength.service.js";

import {
  createMedicineStrengthSchema,
  updateMedicineStrengthSchema,
  medicineStrengthIdSchema,
  medicineStrengthListQuerySchema,
} from "../validators/medicine-strength.validator.js";

// Common error response handler
function handleControllerError(res: Response, error: unknown) {
  if (
    error instanceof Error &&
    error.message === "MEDICINE_STRENGTH_ALREADY_EXISTS"
  ) {
    return res.status(409).json({
      success: false,
      message: "This medicine strength already exists.",
    });
  }

  console.error("Medicine strength controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

// CREATE
export async function createMedicineStrengthController(
  req: Request,
  res: Response
) {
  const validation = createMedicineStrengthSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: validation.error.issues,
    });
  }

  try {
    const medicineStrength =
      await medicineStrengthService.addMedicineStrength(validation.data);

    return res.status(201).json({
      success: true,
      message: "Medicine strength created successfully.",
      data: medicineStrength,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// GET ACTIVE LIST WITH SEARCH AND PAGINATION
export async function getActiveMedicineStrengthsController(
  req: Request,
  res: Response
) {
  const validation = medicineStrengthListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: validation.error.issues,
    });
  }

  try {
    const { search, page, limit } = validation.data;

    const result =
      await medicineStrengthService.getActiveMedicineStrengths(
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
export async function getMedicineStrengthByIdController(
  req: Request,
  res: Response
) {
  const validation = medicineStrengthIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid medicine strength ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const medicineStrength =
      await medicineStrengthService.getMedicineStrengthById(
        validation.data.id
      );

    if (!medicineStrength) {
      return res.status(404).json({
        success: false,
        message: "Medicine strength not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: medicineStrength,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// UPDATE
export async function updateMedicineStrengthController(
  req: Request,
  res: Response
) {
  const idValidation = medicineStrengthIdSchema.safeParse(req.params);
  const bodyValidation = updateMedicineStrengthSchema.safeParse(req.body);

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
    const medicineStrength =
      await medicineStrengthService.editMedicineStrength(
        idValidation.data.id,
        bodyValidation.data
      );

    if (!medicineStrength) {
      return res.status(404).json({
        success: false,
        message: "Medicine strength not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Medicine strength updated successfully.",
      data: medicineStrength,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// DEACTIVATE
export async function deactivateMedicineStrengthController(
  req: Request,
  res: Response
) {
  const validation = medicineStrengthIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid medicine strength ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const medicineStrength =
      await medicineStrengthService.deactivateMedicineStrength(
        validation.data.id
      );

    if (!medicineStrength) {
      return res.status(404).json({
        success: false,
        message: "Active medicine strength not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Medicine strength deactivated successfully.",
      data: medicineStrength,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// ACTIVATE
export async function activateMedicineStrengthController(
  req: Request,
  res: Response
) {
  const validation = medicineStrengthIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid medicine strength ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const medicineStrength =
      await medicineStrengthService.activateMedicineStrength(
        validation.data.id
      );

    if (!medicineStrength) {
      return res.status(404).json({
        success: false,
        message: "Inactive medicine strength not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Medicine strength activated successfully.",
      data: medicineStrength,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// SOFT DELETE
export async function deleteMedicineStrengthController(
  req: Request,
  res: Response
) {
  const validation = medicineStrengthIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid medicine strength ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const medicineStrength =
      await medicineStrengthService.deleteMedicineStrength(
        validation.data.id
      );

    if (!medicineStrength) {
      return res.status(404).json({
        success: false,
        message: "Medicine strength not found or already deleted.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Medicine strength deleted successfully.",
      data: medicineStrength,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// GET DELETED LIST
export async function getDeletedMedicineStrengthsController(
  _req: Request,
  res: Response
) {
  try {
    const medicineStrengths =
      await medicineStrengthService.getDeletedMedicineStrengths();

    return res.status(200).json({
      success: true,
      data: medicineStrengths,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// RESTORE
export async function restoreMedicineStrengthController(
  req: Request,
  res: Response
) {
  const validation = medicineStrengthIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid medicine strength ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const medicineStrength =
      await medicineStrengthService.restoreMedicineStrength(
        validation.data.id
      );

    if (!medicineStrength) {
      return res.status(404).json({
        success: false,
        message: "Deleted medicine strength not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Medicine strength restored successfully.",
      data: medicineStrength,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}
