import * as repository from "../repositories/product-attribute-definition.repository.js";

import type {
  CreateProductAttributeDefinitionInput,
  UpdateProductAttributeDefinitionInput,
} from "../validators/product-attribute-definition.validator.js";

function mapDatabaseError(error: unknown): never {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error
  ) {
    if (error.code === "23505") {
      throw new Error("PRODUCT_ATTRIBUTE_NAME_EXISTS");
    }

    if (error.code === "23503") {
      throw new Error("PRODUCT_ATTRIBUTE_IN_USE");
    }
  }

  throw error;
}

async function validateCategory(
  categoryId: string | null | undefined
): Promise<void> {
  if (categoryId === undefined || categoryId === null) return;

  const exists = await repository.findActiveCategory(categoryId);

  if (!exists) {
    throw new Error("PRODUCT_ATTRIBUTE_CATEGORY_NOT_FOUND");
  }
}

export async function create(
  input: CreateProductAttributeDefinitionInput
) {
  try {
    await validateCategory(input.category_id);

    return await repository.createProductAttributeDefinition(input);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const list = repository.listProductAttributeDefinitions;

export const getById = repository.findProductAttributeDefinitionById;

export async function update(
  id: string,
  input: UpdateProductAttributeDefinitionInput
) {
  try {
    if (Object.hasOwn(input, "category_id")) {
      await validateCategory(input.category_id);
    }

    return await repository.updateProductAttributeDefinition(id, input);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export async function archive(id: string) {
  try {
    return await repository.archiveProductAttributeDefinition(id);
  } catch (error) {
    mapDatabaseError(error);
  }
}

export const listArchived =
  repository.listArchivedProductAttributeDefinitions;

export async function restore(id: string) {
  try {
    return await repository.restoreProductAttributeDefinition(id);
  } catch (error) {
    mapDatabaseError(error);
  }
}