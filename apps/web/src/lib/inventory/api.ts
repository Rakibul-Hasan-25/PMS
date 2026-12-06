import { apiRequest } from "@/lib/api/client";

export type InventoryRow = Record<string, unknown>;
export type InventoryListResponse = {
  success?: boolean;
  data?: InventoryRow[] | InventoryRow;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  message?: string;
  [key: string]: unknown;
};

function query(params: Record<string, string | number | boolean | undefined>) {
  const values = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") values.set(key, String(value));
  }
  const text = values.toString();
  return text ? `?${text}` : "";
}

export function inventoryGet(
  path: string,
  params: Record<string, string | number | boolean | undefined> = {},
) {
  return apiRequest<InventoryListResponse>(`${path}${query(params)}`);
}

export function inventoryMutate(
  path: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown,
) {
  return apiRequest<InventoryListResponse>(path, {
    method,
    body: body as object | undefined,
  });
}

export const inventoryPaths = {
  balances: "/api/inventory/balances",
  movements: "/api/inventory/movements",
  batches: "/api/inventory/batches",
  serials: "/api/inventory/serials",
  lowStock: "/api/inventory/alerts/low-stock",
  expiry: "/api/inventory/alerts/expiry",
  openingStock: "/api/inventory/opening-stock",
  locations: "/api/inventory/locations",
  adjustments: "/api/inventory/adjustments",
  transfers: "/api/inventory/transfers",
  counts: "/api/inventory/counts",
  reorder: "/api/inventory/reorder-levels",
  reports: "/api/inventory/reports",
  serialCounts: "/api/inventory/serial-counts",
  serialReconciliations: "/api/inventory/serial-reconciliations",
  purchases: "/api/purchases",
  suppliers: "/api/suppliers",
} as const;
