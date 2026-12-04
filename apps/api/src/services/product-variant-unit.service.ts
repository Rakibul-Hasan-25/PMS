import * as repository from "../repositories/product-variant-unit.repository.js";

import type {
  CreateProductVariantUnitInput,
  UpdateProductVariantUnitInput,
} from "../validators/product-variant-unit.validator.js";

export async function list(variantId: string) {
  const variant = await repository.findVariant(variantId);

  if (!variant) {
    throw new Error("VARIANT_NOT_FOUND");
  }

  return repository.listByVariant(variantId);
}

export async function create(
  variantId: string,
  input: CreateProductVariantUnitInput
) {
  return repository.createForVariant(variantId, input);
}

export async function update(
  variantId: string,
  unitId: string,
  input: UpdateProductVariantUnitInput
) {
  const variant = await repository.findVariant(variantId);

  if (!variant) {
    throw new Error("VARIANT_NOT_FOUND");
  }

  return repository.updateForVariant(variantId, unitId, input);
}

export async function remove(
  variantId: string,
  unitId: string
) {
  const variant = await repository.findVariant(variantId);

  if (!variant) {
    throw new Error("VARIANT_NOT_FOUND");
  }

  try {
    const removed = await repository.removeFromVariant(
      variantId,
      unitId
    );

    if (!removed) {
      throw new Error("VARIANT_UNIT_NOT_FOUND");
    }

    return true;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23503"
    ) {
      throw new Error("BASE_UNIT_CANNOT_BE_REMOVED");
    }

    throw error;
  }
}

export async function setBase(
  variantId: string,
  unitId: string
) {
  return repository.setBaseUnit(variantId, unitId);
}