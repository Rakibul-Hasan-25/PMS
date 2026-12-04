
import { apiRequest } from "@/lib/api/client";

import type {
  AddProductVariantInput,
  ProductActionResponse,
  ProductCreateInput,
  ProductListParams,
  ProductListResponse,
  ProductResponse,
  ProductUpdateInput,
} from "./types";

/* -------------------------------------------------------------------------- */
/* Query helper                                                                */
/* -------------------------------------------------------------------------- */

function buildQueryString(params: ProductListParams): string {
  const query = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      query.set(key, String(value));
    }
  });

  const queryString = query.toString();

  return queryString ? `?${queryString}` : "";
}

/* -------------------------------------------------------------------------- */
/* Product listing                                                             */
/* -------------------------------------------------------------------------- */

export async function getProducts(
  params: ProductListParams = {},
): Promise<ProductListResponse> {
  return apiRequest<ProductListResponse>(
    `/api/products${buildQueryString(params)}`,
  );
}

/* -------------------------------------------------------------------------- */
/* Archived products                                                           */
/* -------------------------------------------------------------------------- */

export async function getArchivedProducts(
  params: Pick<ProductListParams, "search" | "page" | "limit"> = {},
): Promise<ProductListResponse> {
  return apiRequest<ProductListResponse>(
    `/api/products/archived${buildQueryString(params)}`,
  );
}

/* -------------------------------------------------------------------------- */
/* Product details                                                             */
/* -------------------------------------------------------------------------- */

export async function getProductById(
  id: string,
): Promise<ProductResponse> {
  return apiRequest<ProductResponse>(
    `/api/products/${encodeURIComponent(id)}`,
  );
}

/* -------------------------------------------------------------------------- */
/* Create product with first variant                                           */
/* -------------------------------------------------------------------------- */

export async function createProduct(
  data: ProductCreateInput,
): Promise<ProductResponse> {
  return apiRequest<ProductResponse>("/api/products", {
    method: "POST",
    body: data,
  });
}

/* -------------------------------------------------------------------------- */
/* Update product                                                              */
/* -------------------------------------------------------------------------- */

export async function updateProduct(
  id: string,
  data: ProductUpdateInput,
): Promise<ProductResponse> {
  return apiRequest<ProductResponse>(
    `/api/products/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: data,
    },
  );
}

/* -------------------------------------------------------------------------- */
/* Add another variant                                                         */
/* -------------------------------------------------------------------------- */

export async function addProductVariant(
  id: string,
  data: AddProductVariantInput,
): Promise<ProductResponse> {
  return apiRequest<ProductResponse>(
    `/api/products/${encodeURIComponent(id)}/variants`,
    {
      method: "POST",
      body: data,
    },
  );
}

/* -------------------------------------------------------------------------- */
/* Activate product                                                            */
/* -------------------------------------------------------------------------- */

export async function activateProduct(
  id: string,
): Promise<ProductActionResponse> {
  return apiRequest<ProductActionResponse>(
    `/api/products/${encodeURIComponent(id)}/activate`,
    {
      method: "PATCH",
    },
  );
}

/* -------------------------------------------------------------------------- */
/* Deactivate product                                                          */
/* -------------------------------------------------------------------------- */

export async function deactivateProduct(
  id: string,
): Promise<ProductActionResponse> {
  return apiRequest<ProductActionResponse>(
    `/api/products/${encodeURIComponent(id)}/deactivate`,
    {
      method: "PATCH",
    },
  );
}

/* -------------------------------------------------------------------------- */
/* Archive product                                                             */
/* -------------------------------------------------------------------------- */

export async function archiveProduct(
  id: string,
): Promise<ProductActionResponse> {
  return apiRequest<ProductActionResponse>(
    `/api/products/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    },
  );
}

/* -------------------------------------------------------------------------- */
/* Restore product                                                             */
/* -------------------------------------------------------------------------- */

export async function restoreProduct(
  id: string,
): Promise<ProductActionResponse> {
  return apiRequest<ProductActionResponse>(
    `/api/products/${encodeURIComponent(id)}/restore`,
    {
      method: "PATCH",
    },
  );
}
