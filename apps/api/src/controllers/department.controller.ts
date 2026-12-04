import type { Request, Response } from "express";

import * as service from "../services/department.service.js";

import {
  createDepartmentSchema,
  updateDepartmentSchema,
  departmentIdSchema,
  departmentListQuerySchema,
} from "../validators/department.validator.js";

function handleError(res: Response, error: unknown) {
  if (
    error instanceof Error &&
    error.message === "DEPARTMENT_CODE_OR_NAME_EXISTS"
  ) {
    return res.status(409).json({
      success: false,
      message: "A department with this code or name already exists.",
    });
  }

  if (
    error instanceof Error &&
    error.message === "DEPARTMENT_IN_USE"
  ) {
    return res.status(409).json({
      success: false,
      message:
        "This department is referenced by another record and cannot be removed.",
    });
  }

  console.error("Department controller error:", error);

  return res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
}

export async function createDepartmentController(
  req: Request,
  res: Response
) {
  const parsed = createDepartmentSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: parsed.error.issues,
    });
  }

  try {
    return res.status(201).json({
      success: true,
      message: "Department created successfully.",
      data: await service.create(parsed.data),
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listDepartmentsController(
  req: Request,
  res: Response
) {
  const parsed = departmentListQuerySchema.safeParse(req.query);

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

export async function getDepartmentController(
  req: Request,
  res: Response
) {
  const parsed = departmentIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid department ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.getById(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Department not found.",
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

export async function updateDepartmentController(
  req: Request,
  res: Response
) {
  const id = departmentIdSchema.safeParse(req.params);
  const body = updateDepartmentSchema.safeParse(req.body);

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
        message: "Department not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Department updated successfully.",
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
  const parsed = departmentIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid department ID.",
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
        message:
          "Department not found or already has the requested status.",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Department ${
        active ? "activated" : "deactivated"
      } successfully.`,
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export const activateDepartmentController = (
  req: Request,
  res: Response
) => changeStatus(req, res, true);

export const deactivateDepartmentController = (
  req: Request,
  res: Response
) => changeStatus(req, res, false);

export async function archiveDepartmentController(
  req: Request,
  res: Response
) {
  const parsed = departmentIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid department ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.archive(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Department not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Department archived successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listArchivedDepartmentsController(
  _req: Request,
  res: Response
) {
  try {
    return res.status(200).json({
      success: true,
      data: await service.listArchived(),
    });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function restoreDepartmentController(
  req: Request,
  res: Response
) {
  const parsed = departmentIdSchema.safeParse(req.params);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid department ID.",
      errors: parsed.error.issues,
    });
  }

  try {
    const data = await service.restore(parsed.data.id);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Archived department not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Department restored successfully.",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
}