import * as repository from "../repositories/product.repository.js";

import type {
  AddProductVariantInput,
  CreateProductInput,
  ProductListQuery,
  UpdateProductInput,
} from "../validators/product.validator.js";

import type {
  ProductDetails,
  ProductListResult,
} from "../types/product.types.js";

export class ProductServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "ProductServiceError";
  }
}

function translateError(error: unknown): never {
  if (error instanceof ProductServiceError) {
    throw error;
  }

  if (error instanceof Error) {
    const message = error.message;

    const errors: Record<string, [string, number]> = {
      PRODUCT_NOT_FOUND: ["Product not found.", 404],
      PRODUCT_CATEGORY_INVALID: [
        "The selected product category is invalid or inactive.",
        400,
      ],
      PRODUCT_DEPARTMENT_TYPE_MISMATCH: ["Medicines must use the Pharmacy department.", 400],
      PRODUCT_CATEGORY_TYPE_MISMATCH: ["The selected category does not support this product type.", 400],
      PRODUCT_BRAND_TYPE_MISMATCH: ["The selected brand is not available for this product type.", 400],
      PRODUCT_BRAND_INVALID: [
        "The selected brand is invalid or inactive.",
        400,
      ],
      MEDICINE_BRAND_REQUIRED: [
        "A medicine must have an active brand.",
        400,
      ],
      MEDICINE_DETAILS_REQUIRED: [
        "Medicine strength and dosage form are required.",
        400,
      ],
      MEDICINE_STRENGTH_INVALID: [
        "The selected medicine strength is invalid or inactive.",
        400,
      ],
      MEDICINE_DOSAGE_FORM_INVALID: [
        "The selected dosage form is invalid or inactive.",
        400,
      ],
      PRODUCT_UNIT_INVALID: [
        "One or more selected units are invalid or inactive.",
        400,
      ],
      PRODUCT_BASE_UNIT_INVALID: [
        "The selected base unit is not configured for this variant.",
        400,
      ],
      PRODUCT_BASE_UNIT_FACTOR_MUST_BE_ONE: [
        "The base unit conversion factor must be exactly 1.",
        400,
      ],
      PRODUCT_ATTRIBUTE_INVALID: [
        "One or more selected attributes are invalid for this category.",
        400,
      ],
      VARIANT_NAME_ATTRIBUTE_VALUE_MISSING: [
        "A selected variant-name attribute has no value.",
        400,
      ],
      VARIANT_NAME_ATTRIBUTE_INVALID: [
        "A selected variant-name attribute is invalid.",
        400,
      ],
      PRODUCT_TYPE_MISMATCH: [
        "The submitted product type does not match this product.",
        409,
      ],
    };

    const knownError = errors[message];

    if (knownError) {
      throw new ProductServiceError(knownError[0], knownError[1]);
    }

    if (message.startsWith("MEDICINE_MASTER_INVALID:")) {
      throw new ProductServiceError(
        "One or more selected medicine master records are invalid or inactive.",
        400,
      );
    }

    if (message.startsWith("ATTRIBUTE_REQUIRED:")) {
      const attributeName = message.split(":")[1] ?? "Unknown";
      throw new ProductServiceError(
        `The required attribute is missing: ${attributeName}.`,
        400,
      );
    }

    if (message.startsWith("ATTRIBUTE_VALUE_INVALID:")) {
      const [, name, type] = message.split(":");

      throw new ProductServiceError(
        `The value for attribute '${name ?? "Unknown"}' must be a valid ${(type ?? "value").toLowerCase()}.`,
        400,
      );
    }
  }

  const databaseError = error as {
    code?: string;
    constraint?: string;
  };

  if (databaseError?.code === "23505") {
    const constraint = databaseError.constraint ?? "";

    if (constraint.includes("sku")) {
      throw new ProductServiceError(
        "This SKU code is already registered.",
        409,
      );
    }

    if (constraint.includes("barcode")) {
      throw new ProductServiceError(
        "This barcode is already registered.",
        409,
      );
    }

    if (
      constraint.includes("products_brand_name_unique") ||
      constraint.includes("products_unbranded_name_unique")
    ) {
      throw new ProductServiceError(
        "A product with this name and brand already exists.",
        409,
      );
    }

    throw new ProductServiceError(
      "A record with one of these unique values already exists.",
      409,
    );
  }

  if (databaseError?.code === "23503") {
    throw new ProductServiceError(
      "One or more selected records are invalid or are being used elsewhere.",
      400,
    );
  }

  if (
    databaseError?.code === "23514" ||
    databaseError?.code === "22P02"
  ) {
    throw new ProductServiceError(
      "The submitted product data is invalid.",
      400,
    );
  }

  throw error;
}

async function execute<T>(
  operation: () => Promise<T>,
): Promise<T> {
  try {
    return await operation();
  } catch (error: unknown) {
    return translateError(error);
  }
}

export async function create(
  input: CreateProductInput,
): Promise<ProductDetails> {
  return execute(async () => {
    const id = await repository.createProduct(input);
    const product = await repository.findProductById(id);

    if (!product) {
      throw new ProductServiceError(
        "Product was created but could not be retrieved.",
        500,
      );
    }

    return product;
  });
}

export async function addVariant(
  id: string,
  input: AddProductVariantInput,
): Promise<ProductDetails> {
  return execute(async () => {
    const productId = await repository.addProductVariant(id, input);
    const product = await repository.findProductById(productId);

    if (!product) {
      throw new ProductServiceError("Product not found.", 404);
    }

    return product;
  });
}

export async function list(
  params: ProductListQuery,
): Promise<ProductListResult> {
  return execute(() => repository.listProducts(params));
}

export async function getById(
  id: string,
): Promise<ProductDetails> {
  return execute(async () => {
    const product = await repository.findProductById(id);

    if (!product) {
      throw new ProductServiceError("Product not found.", 404);
    }

    return product;
  });
}

export async function update(
  id: string,
  input: UpdateProductInput,
): Promise<ProductDetails> {
  return execute(async () => {
    const product = await repository.updateProduct(id, input);

    if (!product) {
      throw new ProductServiceError("Product not found.", 404);
    }

    return product;
  });
}

export async function activate(
  id: string,
): Promise<ProductDetails> {
  return execute(async () => {
    const product = await repository.setProductActive(id, true);

    if (!product) {
      throw new ProductServiceError(
        "Product not found or already active.",
        404,
      );
    }

    return product;
  });
}

export async function deactivate(
  id: string,
): Promise<ProductDetails> {
  return execute(async () => {
    const product = await repository.setProductActive(id, false);

    if (!product) {
      throw new ProductServiceError(
        "Product not found or already inactive.",
        404,
      );
    }

    return product;
  });
}

export async function archive(
  id: string,
): Promise<ProductDetails> {
  return execute(async () => {
    const product = await repository.archiveProduct(id);

    if (!product) {
      throw new ProductServiceError(
        "Product not found or already archived.",
        404,
      );
    }

    return product;
  });
}

export async function listArchived(
  search: string,
  page: number,
  limit: number,
): Promise<ProductListResult> {
  return execute(() =>
    repository.listArchivedProducts(search, page, limit),
  );
}

export async function restore(
  id: string,
): Promise<ProductDetails> {
  return execute(async () => {
    const product = await repository.restoreProduct(id);

    if (!product) {
      throw new ProductServiceError(
        "Archived product not found.",
        404,
      );
    }

    return product;
  });
}
