import type { Request, Response } from "express";
import * as service from "../services/unit.service.js";

import {
  createUnitSchema,
  updateUnitSchema,
  unitIdSchema,
  unitListQuerySchema,
} from "../validators/unit.validator.js";

function handleError(res: Response, error: unknown) {
  if (
    error instanceof Error &&
    error.message === "UNIT_CODE_OR_NAME_EXISTS"
  ) {
    return res.status(409).json({
      success: false,
      message:
        "A unit with this code or name already exists.",
    });
  }

  if (
    error instanceof Error &&
    error.message === "UNIT_IN_USE"
  ) {
    return res.status(409).json({
      success: false,
      message:
        "This unit is referenced by another record and cannot be removed.",
    });
  }

  console.error("Unit controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

export async function createUnitController(
  req: Request,
  res: Response
) {
  const parsed = createUnitSchema.safeParse(req.body);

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
      message: "Unit created successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listUnitsController(
  req: Request,
  res: Response
) {
  const parsed = unitListQuerySchema.safeParse(req.query);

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
      parsed.data.status,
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
        totalPages: Math.ceil(
          result.total / parsed.data.limit
        ),
      },
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getUnitController(
  req: Request,
  res: Response
) {
  const parsed = unitIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid unit ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.getById(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Unit not found.",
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

export async function updateUnitController(
  req: Request,
  res: Response
) {
  const id = unitIdSchema.safeParse(req.params);
  const body = updateUnitSchema.safeParse(req.body);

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
    const data = await service.update(
      id.data.id,
      body.data
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Unit not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Unit updated successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

async function changeStatus(
  req: Request,
  res: Response,
  isActive: boolean
) {
  const parsed = unitIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid unit ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = isActive
      ? await service.activate(parsed.data.id)
      : await service.deactivate(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message:
          "Unit not found or already has the requested status.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Unit ${
        isActive ? "activated" : "deactivated"
      } successfully.`,
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export const activateUnitController = (
  req: Request,
  res: Response
) => changeStatus(req, res, true);

export const deactivateUnitController = (
  req: Request,
  res: Response
) => changeStatus(req, res, false);

export async function archiveUnitController(
  req: Request,
  res: Response
) {
  const parsed = unitIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid unit ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.archive(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Unit not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Unit archived successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listArchivedUnitsController(
  _req: Request,
  res: Response
) {
  try {
    const data = await service.listArchived();

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function restoreUnitController(
  req: Request,
  res: Response
) {
  const parsed = unitIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid unit ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.restore(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Archived unit not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Unit restored successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}