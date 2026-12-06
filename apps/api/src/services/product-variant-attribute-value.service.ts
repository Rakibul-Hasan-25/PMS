import * as repository from "../repositories/product-variant-attribute-value.repository.js";

import type {
  AttributeDataType,
} from "../types/product-variant-attribute-value.types.js";

import type {
  UpsertProductVariantAttributeValueInput,
} from "../validators/product-variant-attribute-value.validator.js";

export function validateValue(
  dataType: AttributeDataType,
  value: string
): void {
  switch (dataType) {
    case "TEXT":
      return;

    case "NUMBER": {
      const numberPattern =
        /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

      if (!numberPattern.test(value) || !Number.isFinite(Number(value))) {
        throw new Error("INVALID_ATTRIBUTE_NUMBER");
      }

      return;
    }

    case "BOOLEAN": {
      if (!["true", "false"].includes(value.toLowerCase())) {
        throw new Error("INVALID_ATTRIBUTE_BOOLEAN");
      }

      return;
    }

    case "DATE": {
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;

      if (!datePattern.test(value)) {
        throw new Error("INVALID_ATTRIBUTE_DATE");
      }

      const parsedDate = new Date(`${value}T00:00:00.000Z`);

      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== value
      ) {
        throw new Error("INVALID_ATTRIBUTE_DATE");
      }

      return;
    }
  }
}

export async function listByVariant(variantId: string) {
  const variant = await repository.findProductVariantContext(variantId);

  if (!variant) {
    throw new Error("PRODUCT_VARIANT_NOT_FOUND");
  }

  return repository.listValuesByVariant(variantId);
}

export async function saveValue(
  variantId: string,
  attributeDefinitionId: string,
  input: UpsertProductVariantAttributeValueInput
) {
  const variant = await repository.findProductVariantContext(variantId);

  if (!variant) {
    throw new Error("PRODUCT_VARIANT_NOT_FOUND");
  }

  const definition =
    await repository.findAttributeDefinitionContext(attributeDefinitionId);

  if (!definition) {
    throw new Error("ATTRIBUTE_DEFINITION_NOT_FOUND");
  }

  if (
    definition.category_id !== null &&
    definition.category_id !== variant.category_id
  ) {
    throw new Error("ATTRIBUTE_CATEGORY_MISMATCH");
  }

  validateValue(definition.data_type, input.value_text);

  try {
    return await repository.upsertValue(
      variantId,
      attributeDefinitionId,
      input.value_text
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23503"
    ) {
      throw new Error("ATTRIBUTE_VALUE_REFERENCE_INVALID");
    }

    throw error;
  }
}

export async function removeValue(
  variantId: string,
  attributeDefinitionId: string
) {
  const variant = await repository.findProductVariantContext(variantId);

  if (!variant) {
    throw new Error("PRODUCT_VARIANT_NOT_FOUND");
  }

  const deleted = await repository.deleteValue(
    variantId,
    attributeDefinitionId
  );

  if (!deleted) {
    throw new Error("ATTRIBUTE_VALUE_NOT_FOUND");
  }

  return { deleted: true };
}
