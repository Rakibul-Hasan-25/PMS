
import type { Request, Response } from "express";

import * as manufacturerService from "../services/manufacturer.service.js";

import {
  createManufacturerSchema,
  updateManufacturerSchema,
  manufacturerIdSchema,
  manufacturerListQuerySchema,
} from "../validators/manufacturer.validator.js";

function handleControllerError(res: Response, error: unknown) {
  if (
    error instanceof Error &&
    error.message === "MANUFACTURER_ALREADY_EXISTS"
  ) {
    return res.status(409).json({
      success: false,
      message: "This manufacturer already exists.",
    });
  }

  console.error("Manufacturer controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

// CREATE
export async function createManufacturerController(
  req: Request,
  res: Response
) {
  const validation = createManufacturerSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: validation.error.issues,
    });
  }

  try {
    const manufacturer = await manufacturerService.addManufacturer(
      validation.data
    );

    return res.status(201).json({
      success: true,
      message: "Manufacturer created successfully.",
      data: manufacturer,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// GET ACTIVE LIST WITH SEARCH AND PAGINATION
export async function getActiveManufacturersController(
  req: Request,
  res: Response
) {
  const validation = manufacturerListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid query parameters.",
      errors: validation.error.issues,
    });
  }

  try {
    const { search, page, limit } = validation.data;

    const result = await manufacturerService.getActiveManufacturers(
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
export async function getManufacturerByIdController(
  req: Request,
  res: Response
) {
  const validation = manufacturerIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid manufacturer ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const manufacturer = await manufacturerService.getManufacturerById(
      validation.data.id
    );

    if (!manufacturer) {
      return res.status(404).json({
        success: false,
        message: "Manufacturer not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: manufacturer,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// UPDATE
export async function updateManufacturerController(
  req: Request,
  res: Response
) {
  const idValidation = manufacturerIdSchema.safeParse(req.params);
  const bodyValidation = updateManufacturerSchema.safeParse(req.body);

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
    const manufacturer = await manufacturerService.editManufacturer(
      idValidation.data.id,
      bodyValidation.data
    );

    if (!manufacturer) {
      return res.status(404).json({
        success: false,
        message: "Manufacturer not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Manufacturer updated successfully.",
      data: manufacturer,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// DEACTIVATE
export async function deactivateManufacturerController(
  req: Request,
  res: Response
) {
  const validation = manufacturerIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid manufacturer ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const manufacturer = await manufacturerService.deactivateManufacturer(
      validation.data.id
    );

    if (!manufacturer) {
      return res.status(404).json({
        success: false,
        message: "Active manufacturer not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Manufacturer deactivated successfully.",
      data: manufacturer,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// ACTIVATE
export async function activateManufacturerController(
  req: Request,
  res: Response
) {
  const validation = manufacturerIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid manufacturer ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const manufacturer = await manufacturerService.activateManufacturer(
      validation.data.id
    );

    if (!manufacturer) {
      return res.status(404).json({
        success: false,
        message: "Inactive manufacturer not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Manufacturer activated successfully.",
      data: manufacturer,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// SOFT DELETE
export async function deleteManufacturerController(
  req: Request,
  res: Response
) {
  const validation = manufacturerIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid manufacturer ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const manufacturer = await manufacturerService.deleteManufacturer(
      validation.data.id
    );

    if (!manufacturer) {
      return res.status(404).json({
        success: false,
        message: "Manufacturer not found or already deleted.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Manufacturer deleted successfully.",
      data: manufacturer,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// GET DELETED LIST
export async function getDeletedManufacturersController(
  _req: Request,
  res: Response
) {
  try {
    const manufacturers =
      await manufacturerService.getDeletedManufacturers();

    return res.status(200).json({
      success: true,
      data: manufacturers,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}

// RESTORE
export async function restoreManufacturerController(
  req: Request,
  res: Response
) {
  const validation = manufacturerIdSchema.safeParse(req.params);

  if (!validation.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid manufacturer ID.",
      errors: validation.error.issues,
    });
  }

  try {
    const manufacturer = await manufacturerService.restoreManufacturer(
      validation.data.id
    );

    if (!manufacturer) {
      return res.status(404).json({
        success: false,
        message: "Deleted manufacturer not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Manufacturer restored successfully.",
      data: manufacturer,
    });
  } catch (error) {
    return handleControllerError(res, error);
  }
}
