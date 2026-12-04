import * as repository from "../repositories/department.repository.js";

import type {
  CreateDepartmentInput,
  UpdateDepartmentInput,
} from "../validators/department.validator.js";

function mapDatabaseError(error: unknown): never {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error
  ) {
    if (error.code === "23505") {
      throw new Error("DEPARTMENT_CODE_OR_NAME_EXISTS");
    }

    if (error.code === "23503") {
      throw new Error("DEPARTMENT_IN_USE");
    }
  }

  throw error;
}

export async function create(input: CreateDepartmentInput) {
  try {
    return await repository.createDepartment(input);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const list = repository.listDepartments;

export const getById = repository.findDepartmentById;

export async function update(
  id: string,
  input: UpdateDepartmentInput
) {
  try {
    return await repository.updateDepartment(id, input);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const activate = (id: string) =>
  repository.setDepartmentActive(id, true);

export const deactivate = (id: string) =>
  repository.setDepartmentActive(id, false);

export async function archive(id: string) {
  try {
    return await repository.archiveDepartment(id);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const listArchived = repository.listArchivedDepartments;

export async function restore(id: string) {
  try {
    return await repository.restoreDepartment(id);
  } catch (error) {
    mapDatabaseError(error);
  }
}