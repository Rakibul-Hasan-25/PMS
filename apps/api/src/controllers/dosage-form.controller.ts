
import type { Request, Response } from "express";

import * as dosageFormService from "../services/dosage-form.service.js";

import {
  createDosageFormSchema,
  updateDosageFormSchema,
  dosageFormIdSchema,
  dosageFormListQuerySchema,
} from "../validators/dosage-form.validator.js";

function handleControllerError(res: Response, error: unknown) {
  if (
    error instanceof Error &&
    error.message === "DOSAGE_FORM_ALREADY_EXISTS"
  ) {
    return res.status(409).json({
      success: false,
      message: "This dosage form already exists.",
    });
  }

  console.error("Dosage form controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

// CREATE
export async function createDosageFormController(
  req: Request,
  res: Response
) {
  const validation = createDosageFormSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: validation.error.issues,
    });
  }

  try {
    const dosageForm = await dosageFormService.addDosageForm(
      validation.data
    );

    return res.status(201).json({
      success: true,
      message: "Dosage form created successfully.",
      data: dosageForm,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// GET ACTIVE LIST
export async function getActiveDosageFormsController(
  req: Request,
  res: Response
) {
  const validation = dosageFormListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: validation.error.issues,
    });
  }

  try {
    const { search, page, limit } = validation.data;

    const result = await dosageFormService.getActiveDosageForms(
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
export async function getDosageFormByIdController(
  req: Request,
  res: Response
) {
  const validation = dosageFormIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid dosage form ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const dosageForm = await dosageFormService.getDosageFormById(
      validation.data.id
    );

    if (!dosageForm) {
      return res.status(404).json({
        success: false,
        message: "Dosage form not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: dosageForm,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// UPDATE
export async function updateDosageFormController(
  req: Request,
  res: Response
) {
  const idValidation = dosageFormIdSchema.safeParse(req.params);
  const bodyValidation = updateDosageFormSchema.safeParse(req.body);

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
    const dosageForm = await dosageFormService.editDosageForm(
      idValidation.data.id,
      bodyValidation.data
    );

    if (!dosageForm) {
      return res.status(404).json({
        success: false,
        message: "Dosage form not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Dosage form updated successfully.",
      data: dosageForm,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// DEACTIVATE
export async function deactivateDosageFormController(
  req: Request,
  res: Response
) {
  const validation = dosageFormIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid dosage form ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const dosageForm = await dosageFormService.deactivateDosageForm(
      validation.data.id
    );

    if (!dosageForm) {
      return res.status(404).json({
        success: false,
        message: "Active dosage form not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Dosage form deactivated successfully.",
      data: dosageForm,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// ACTIVATE
export async function activateDosageFormController(
  req: Request,
  res: Response
) {
  const validation = dosageFormIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid dosage form ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const dosageForm = await dosageFormService.activateDosageForm(
      validation.data.id
    );

    if (!dosageForm) {
      return res.status(404).json({
        success: false,
        message: "Inactive dosage form not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Dosage form activated successfully.",
      data: dosageForm,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// SOFT DELETE
export async function deleteDosageFormController(
  req: Request,
  res: Response
) {
  const validation = dosageFormIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid dosage form ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const dosageForm = await dosageFormService.deleteDosageForm(
      validation.data.id
    );

    if (!dosageForm) {
      return res.status(404).json({
        success: false,
        message: "Dosage form not found or already deleted.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Dosage form deleted successfully.",
      data: dosageForm,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// GET DELETED LIST
export async function getDeletedDosageFormsController(
  _req: Request,
  res: Response
) {
  try {
    const dosageForms = await dosageFormService.getDeletedDosageForms();

    return res.status(200).json({
      success: true,
      data: dosageForms,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// RESTORE
export async function restoreDosageFormController(
  req: Request,
  res: Response
) {
  const validation = dosageFormIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid dosage form ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const dosageForm = await dosageFormService.restoreDosageForm(
      validation.data.id
    );

    if (!dosageForm) {
      return res.status(404).json({
        success: false,
        message: "Deleted dosage form not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Dosage form restored successfully.",
      data: dosageForm,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}
