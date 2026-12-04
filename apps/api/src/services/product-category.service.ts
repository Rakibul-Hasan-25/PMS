import * as repository from "../repositories/product-category.repository.js";
import type {
  CreateProductCategoryInput,
  UpdateProductCategoryInput,
} from "../validators/product-category.validator.js";

function mapDatabaseError(error: unknown): never {
  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === "23505") {
      throw new Error("PRODUCT_CATEGORY_NAME_EXISTS");
    }

    if (error.code === "23503") {
      throw new Error("PRODUCT_CATEGORY_IN_USE");
    }
  }

  throw error;
}

async function validateParent(
  parentId: string | null | undefined,
  departmentId: string,
  currentCategoryId?: string
): Promise<void> {
  if (!parentId) return;

  if (currentCategoryId && parentId === currentCategoryId) {
    throw new Error("PRODUCT_CATEGORY_CANNOT_BE_OWN_PARENT");
  }

  const parent = await repository.findParentCategory(parentId);

  if (!parent) {
    throw new Error("PRODUCT_CATEGORY_PARENT_NOT_FOUND");
  }

  if (parent.department_id !== departmentId) {
    throw new Error("PRODUCT_CATEGORY_PARENT_DEPARTMENT_MISMATCH");
  }

  if (!parent.is_active) {
    throw new Error("PRODUCT_CATEGORY_PARENT_INACTIVE");
  }

  if (
    currentCategoryId &&
    await repository.isDescendantCategory(currentCategoryId, parentId)
  ) {
    throw new Error("PRODUCT_CATEGORY_CYCLE_NOT_ALLOWED");
  }
}

export async function create(input: CreateProductCategoryInput) {
  try {
    const department = await repository.findDepartmentForCategory(
      input.department_id
    );

    if (!department) {
      throw new Error("PRODUCT_CATEGORY_DEPARTMENT_NOT_FOUND");
    }

    if (!department.is_active) {
      throw new Error("PRODUCT_CATEGORY_DEPARTMENT_INACTIVE");
    }

    await validateParent(input.parent_id, input.department_id);

    return await repository.createProductCategory(input);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const list = repository.listProductCategories;
export const getById = repository.findProductCategoryById;

export async function update(
  id: string,
  input: UpdateProductCategoryInput
) {
  try {
    const current = await repository.findProductCategoryById(id);

    if (!current) return null;

    if (Object.hasOwn(input, "parent_id")) {
      await validateParent(
        input.parent_id,
        current.department_id,
        current.id
      );
    }

    return await repository.updateProductCategory(id, input);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const activate = (id: string) =>
  repository.setProductCategoryActive(id, true);

export const deactivate = (id: string) =>
  repository.setProductCategoryActive(id, false);

export async function archive(id: string) {
  try {
    return await repository.archiveProductCategory(id);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const listArchived = repository.listArchivedProductCategories;

export async function restore(id: string) {
  try {
    return await repository.restoreProductCategory(id);
  } catch (error) {
    mapDatabaseError(error);
  }
}