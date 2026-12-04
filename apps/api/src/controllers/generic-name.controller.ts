
import type { Request, Response } from "express";
import { getActiveGenericNames } from "../services/generic-name.service.js";
import { addGenericName } from "../services/generic-name.service.js";
import { createGenericNameSchema } from "../validators/generic-name.validator.js";
import { editGenericName } from "../services/generic-name.service.js";

import {
  updateGenericNameSchema,
  genericNameIdSchema,
} from "../validators/generic-name.validator.js";
import {
  deactivateGenericName as deactivateGenericNameService,
} from "../services/generic-name.service.js";
import {
  activateGenericName as activateGenericNameService,
} from "../services/generic-name.service.js";
import {
  deleteGenericName as deleteGenericNameService,
} from "../services/generic-name.service.js";
import {
  restoreGenericName as restoreGenericNameService,
} from "../services/generic-name.service.js";
import {
  getDeletedGenericNames,
} from "../services/generic-name.service.js";
import {
  genericNameListQuerySchema,
} from "../validators/generic-name.validator.js";
export async function getGenericNames(
  req: Request,
  res: Response
) {
  const validation = genericNameListQuerySchema.safeParse(req.query);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid query parameters",
      errors: validation.error.issues,
    });
    return;
  }

  try {
    const { search, page, limit } = validation.data;

    const result = await getActiveGenericNames(
      search,
      page,
      limit
    );

    res.status(200).json({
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
    console.error("Failed to retrieve generic names:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve generic names",
    });
  }
}

export async function createGenericName(
  req: Request,
  res: Response
) {
  const validation = createGenericNameSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: validation.error.issues,
    });
    return;
  }

  try {
    const genericName = await addGenericName(validation.data.name);

    res.status(201).json({
      success: true,
      message: "Generic name created successfully",
      data: genericName,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "GENERIC_NAME_ALREADY_EXISTS"
    ) {
      res.status(409).json({
        success: false,
        message: "This generic name already exists",
      });
      return;
    }

    console.error("Failed to create generic name:", error);

    res.status(500).json({
      success: false,
      message: "Failed to create generic name",
    });
  }
}
export async function updateGenericName(
  req: Request,
  res: Response
) {
  const idValidation = genericNameIdSchema.safeParse(req.params);

  if (!idValidation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid generic name ID",
      errors: idValidation.error.issues,
    });
    return;
  }

  const bodyValidation = updateGenericNameSchema.safeParse(req.body);

  if (!bodyValidation.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: bodyValidation.error.issues,
    });
    return;
  }

  try {
    const genericName = await editGenericName(
      idValidation.data.id,
      bodyValidation.data.name
    );

    if (!genericName) {
      res.status(404).json({
        success: false,
        message: "Generic name not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Generic name updated successfully",
      data: genericName,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "GENERIC_NAME_ALREADY_EXISTS"
    ) {
      res.status(409).json({
        success: false,
        message: "This generic name already exists",
      });
      return;
    }

    console.error("Failed to update generic name:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update generic name",
    });
  }
}
export async function deactivateGenericName(
  req: Request,
  res: Response
) {
  const idValidation = genericNameIdSchema.safeParse(req.params);

  if (!idValidation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid generic name ID",
      errors: idValidation.error.issues,
    });
    return;
  }

  try {
    const genericName = await deactivateGenericNameService(
      idValidation.data.id
    );

    if (!genericName) {
      res.status(404).json({
        success: false,
        message: "Generic name not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Generic name deactivated successfully",
      data: genericName,
    });
  } catch (error) {
    console.error("Failed to deactivate generic name:", error);

    res.status(500).json({
      success: false,
      message: "Failed to deactivate generic name",
    });
  }
}
export async function activateGenericName(
  req: Request,
  res: Response
) {
  const idValidation = genericNameIdSchema.safeParse(req.params);

  if (!idValidation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid generic name ID",
      errors: idValidation.error.issues,
    });
    return;
  }

  try {
    const genericName = await activateGenericNameService(
      idValidation.data.id
    );

    if (!genericName) {
      res.status(404).json({
        success: false,
        message: "Generic name not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Generic name activated successfully",
      data: genericName,
    });
  } catch (error) {
    console.error("Failed to activate generic name:", error);

    res.status(500).json({
      success: false,
      message: "Failed to activate generic name",
    });
  }
}
export async function deleteGenericName(
  req: Request,
  res: Response
) {
  const idValidation = genericNameIdSchema.safeParse(req.params);

  if (!idValidation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid generic name ID",
      errors: idValidation.error.issues,
    });
    return;
  }

  try {
    const genericName = await deleteGenericNameService(
      idValidation.data.id
    );

    if (!genericName) {
      res.status(404).json({
        success: false,
        message: "Generic name not found or already deleted",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Generic name deleted successfully",
      data: genericName,
    });
  } catch (error) {
    console.error("Failed to delete generic name:", error);

    res.status(500).json({
      success: false,
      message: "Failed to delete generic name",
    });
  }
}
export async function restoreGenericName(
  req: Request,
  res: Response
) {
  const idValidation = genericNameIdSchema.safeParse(req.params);

  if (!idValidation.success) {
    res.status(400).json({
      success: false,
      message: "Invalid generic name ID",
      errors: idValidation.error.issues,
    });
    return;
  }

  try {
    const genericName = await restoreGenericNameService(
      idValidation.data.id
    );

    if (!genericName) {
      res.status(404).json({
        success: false,
        message: "Deleted generic name not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Generic name restored successfully",
      data: genericName,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "GENERIC_NAME_ALREADY_EXISTS"
    ) {
      res.status(409).json({
        success: false,
        message: "A generic name with this value already exists",
      });
      return;
    }

    console.error("Failed to restore generic name:", error);

    res.status(500).json({
      success: false,
      message: "Failed to restore generic name",
    });
  }
}
export async function getDeletedGenericNamesController(
  req: Request,
  res: Response
) {
  try {
    const deletedGenericNames = await getDeletedGenericNames();

    res.status(200).json({
      success: true,
      count: deletedGenericNames.length,
      data: deletedGenericNames,
    });
  } catch (error) {
    console.error("Failed to retrieve deleted generic names:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve deleted generic names",
    });
  }
}