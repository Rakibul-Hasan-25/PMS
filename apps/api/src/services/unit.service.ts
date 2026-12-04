import * as repository from "../repositories/unit.repository.js";
import type {
  CreateUnitInput,
  UpdateUnitInput,
} from "../validators/unit.validator.js";

function mapDatabaseError(error: unknown): never {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error
  ) {
    if (error.code === "23505") {
      throw new Error("UNIT_CODE_OR_NAME_EXISTS");
    }

    if (error.code === "23503") {
      throw new Error("UNIT_IN_USE");
    }
  }

  throw error;
}

export async function create(input: CreateUnitInput) {
  try {
    return await repository.createUnit(input);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const list = repository.listUnits;
export const getById = repository.findUnitById;

export async function update(
  id: string,
  input: UpdateUnitInput
) {
  try {
    return await repository.updateUnit(id, input);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const activate = (id: string) =>
  repository.setUnitActive(id, true);

export const deactivate = (id: string) =>
  repository.setUnitActive(id, false);

export async function archive(id: string) {
  try {
    return await repository.archiveUnit(id);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const listArchived = repository.listArchivedUnits;

export async function restore(id: string) {
  try {
    return await repository.restoreUnit(id);
  } catch (error) {
    mapDatabaseError(error);
  }
}