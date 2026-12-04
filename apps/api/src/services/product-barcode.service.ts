import * as repository from "../repositories/product-barcode.repository.js";

import type {
  CreateProductBarcodeInput,
  UpdateProductBarcodeInput,
} from "../validators/product-barcode.validator.js";

export async function list(variantId: string) {
  const exists = await repository.findActiveVariant(variantId);

  if (!exists) {
    throw new Error("VARIANT_NOT_FOUND");
  }

  return repository.listByVariant(variantId);
}

export async function create(
  variantId: string,
  input: CreateProductBarcodeInput
) {
  return repository.createForVariant(variantId, input);
}

export async function update(
  barcodeId: string,
  input: UpdateProductBarcodeInput
) {
  return repository.updateBarcode(barcodeId, input);
}

export async function setPrimary(barcodeId: string) {
  return repository.setPrimaryBarcode(barcodeId);
}

export async function archive(barcodeId: string) {
  return repository.archiveBarcode(barcodeId);
}

export async function lookup(barcodeValue: string) {
  return repository.lookupBarcode(barcodeValue);
}