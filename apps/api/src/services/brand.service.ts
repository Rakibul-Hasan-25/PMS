import * as repository from "../repositories/brand.repository.js";
import type {
  CreateBrandInput,
  UpdateBrandInput,
} from "../validators/brand.validator.js";

function mapDatabaseError(error: unknown): never {
  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === "23505") {
      throw new Error("BRAND_NAME_EXISTS");
    }

    if (error.code === "23503") {
      throw new Error("BRAND_IN_USE");
    }
  }

  throw error;
}

export async function create(input: CreateBrandInput) {
  try {
    return await repository.createBrand(input);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const list = repository.listBrands;
export const getById = repository.findBrandById;

export async function update(id: string, input: UpdateBrandInput) {
  try {
    return await repository.updateBrand(id, input);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const activate = (id: string) =>
  repository.setBrandActive(id, true);

export const deactivate = (id: string) =>
  repository.setBrandActive(id, false);

export async function archive(id: string) {
  try {
    return await repository.archiveBrand(id);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const listArchived = repository.listArchivedBrands;

export async function restore(id: string) {
  try {
    return await repository.restoreBrand(id);
  } catch (error) {
    mapDatabaseError(error);
  }
}