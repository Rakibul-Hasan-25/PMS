
"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  Plus,
  Search,
  RefreshCw,
  Package,
  Archive,
  RotateCcw,
  Power,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Barcode,
  Box,
  Settings2,
  Pencil,
} from "lucide-react";

import ProductFormDialog from "@/components/forms/product-form-dialog";

import {
  getProducts,
  getArchivedProducts,
  getProductById,
  activateProduct,
  deactivateProduct,
  archiveProduct,
  restoreProduct,
} from "@/lib/products/api";

import type {
  Product,
  ProductListParams,
  ProductPagination,
  ProductStatus,
  ProductType,
  ProductVariant,
} from "@/lib/products/types";

/* -------------------------------------------------------------------------- */
/* Table column configuration                                                 */
/* -------------------------------------------------------------------------- */

type ProductColumn =
  | "product"
  | "brand"
  | "category"
  | "department"
  | "variantCount"
  | "status";

type ProductColumnPreferences = {
  all: ProductColumn[];
  medicine: ProductColumn[];
  general: ProductColumn[];
};

const DEFAULT_COLUMNS: ProductColumnPreferences = {
  all: [
    "product",
    "brand",
    "category",
    "department",
    "variantCount",
    "status",
  ],
  medicine: [
    "product",
    "brand",
    "category",
    "variantCount",
    "status",
  ],
  general: [
    "product",
    "brand",
    "department",
    "category",
    "variantCount",
    "status",
  ],
};

const COLUMN_STORAGE_KEY = "pms-product-table-columns-v1";

const COLUMN_OPTIONS: Record<
  "all" | "medicine" | "general",
  { id: ProductColumn; label: string }[]
> = {
  all: [
    { id: "product", label: "Product name" },
    { id: "brand", label: "Brand" },
    { id: "category", label: "Category" },
    { id: "department", label: "Department" },
    { id: "variantCount", label: "Variant count" },
    { id: "status", label: "Status" },
  ],
  medicine: [
    { id: "product", label: "Medicine name" },
    { id: "brand", label: "Brand" },
    { id: "category", label: "Product category" },
    { id: "department", label: "Department" },
    { id: "variantCount", label: "Variant count" },
    { id: "status", label: "Status" },
  ],
  general: [
    { id: "product", label: "Product name" },
    { id: "brand", label: "Brand" },
    { id: "department", label: "Department" },
    { id: "category", label: "Product category" },
    { id: "variantCount", label: "Variant count" },
    { id: "status", label: "Status" },
  ],
};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function isProductColumn(value: unknown): value is ProductColumn {
  return [
    "product",
    "brand",
    "category",
    "department",
    "variantCount",
    "status",
  ].includes(String(value));
}

function getProductTypeLabel(product: Product) {
  return product.product_type === "MEDICINE"
    ? "Medicine"
    : product.product_type === "GENERAL"
      ? "General"
      : "—";
}

function getProductTypeStyle(product: Product) {
  return product.product_type === "MEDICINE"
    ? "bg-blue-50 text-blue-700"
    : "bg-purple-50 text-purple-700";
}

function getStatusStyle(isActive: boolean) {
  return isActive
    ? "bg-emerald-50 text-emerald-700"
    : "bg-gray-100 text-gray-600";
}

function getTrackingPolicyLabel(policy: string) {
  const labels: Record<string, string> = {
    QUANTITY: "Quantity",
    BATCH: "Batch",
    BATCH_EXPIRY: "Batch + Expiry",
    SERIAL: "Serial",
  };

  return labels[policy] ?? policy;
}

function getPurchaseUnits(variant: ProductVariant) {
  return variant.units?.filter((unit) => unit.is_purchase_unit) ?? [];
}

function getSaleUnits(variant: ProductVariant) {
  return variant.units?.filter((unit) => unit.is_sale_unit) ?? [];
}

/* -------------------------------------------------------------------------- */
/* Component                                                                  */
/* -------------------------------------------------------------------------- */

export default function ProductsPage() {
  /* ------------------------------------------------------------------------ */
  /* State                                                                    */
  /* ------------------------------------------------------------------------ */

  const [products, setProducts] = useState<Product[]>([]);

  const [pagination, setPagination] = useState<ProductPagination>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });

  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const productRequestId = useRef(0);

  const [status, setStatus] = useState<ProductStatus>("active");

  const [productType, setProductType] = useState<
    "all" | ProductType
  >("all");

  const [showArchived, setShowArchived] = useState(false);

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const [error, setError] = useState("");

  const [createDialogOpen, setCreateDialogOpen] = useState(false);

  // Product editing.
  const [editingProduct, setEditingProduct] = useState<Product | null>(
    null,
  );
  const [editLoading, setEditLoading] = useState(false);

  // Expandable product details.
  const [expandedProducts, setExpandedProducts] = useState<Set<string>>(
    new Set(),
  );

  const [productDetails, setProductDetails] = useState<
    Record<string, Product>
  >({});

  const [detailsLoading, setDetailsLoading] = useState<
    Record<string, boolean>
  >({});

  const [detailsErrors, setDetailsErrors] = useState<
    Record<string, string>
  >({});

  // Column preferences.
  const [columnPreferences, setColumnPreferences] =
    useState<ProductColumnPreferences>(DEFAULT_COLUMNS);

  const [preferencesLoaded, setPreferencesLoaded] = useState(false);

  /* ------------------------------------------------------------------------ */
  /* Load and save column preferences                                         */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(COLUMN_STORAGE_KEY);

      if (saved) {
        const parsed = JSON.parse(saved);

        const normalize = (
          value: unknown,
          fallback: ProductColumn[],
        ): ProductColumn[] => {
          if (!Array.isArray(value)) return fallback;

          const valid = value.filter(isProductColumn);

          return valid.includes("product")
            ? Array.from(new Set(valid))
            : ["product", ...valid];
        };

        setColumnPreferences({
          all: normalize(parsed.all, DEFAULT_COLUMNS.all),
          medicine: normalize(
            parsed.medicine,
            DEFAULT_COLUMNS.medicine,
          ),
          general: normalize(
            parsed.general,
            DEFAULT_COLUMNS.general,
          ),
        });
      }
    } catch {
      // Keep default preferences if stored data is invalid.
    } finally {
      setPreferencesLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!preferencesLoaded) return;

    try {
      window.localStorage.setItem(
        COLUMN_STORAGE_KEY,
        JSON.stringify(columnPreferences),
      );
    } catch {
      // The page continues to work if local storage is unavailable.
    }
  }, [columnPreferences, preferencesLoaded]);

  /* ------------------------------------------------------------------------ */
  /* Current column configuration                                             */
  /* ------------------------------------------------------------------------ */

  const preferenceKey =
    productType === "MEDICINE"
      ? "medicine"
      : productType === "GENERAL"
        ? "general"
        : "all";

  const availableColumns = COLUMN_OPTIONS[preferenceKey];

  const visibleColumns = columnPreferences[preferenceKey];

  const toggleColumn = (column: ProductColumn) => {
    setColumnPreferences((previous) => {
      const current = previous[preferenceKey];

      if (column === "product") return previous;

      const next = current.includes(column)
        ? current.filter((item) => item !== column)
        : [...current, column];

      return {
        ...previous,
        [preferenceKey]: next,
      };
    });
  };

  const resetColumns = () => {
    setColumnPreferences((previous) => ({
      ...previous,
      [preferenceKey]: [...DEFAULT_COLUMNS[preferenceKey]],
    }));
  };

  /* ------------------------------------------------------------------------ */
  /* Load products                                                            */
  /* ------------------------------------------------------------------------ */

  const loadProducts = useCallback(async () => {
    const requestId = ++productRequestId.current;
    try {
      setLoading(true);
      setError("");

      const params: ProductListParams = {
        search,
        page: pagination.page,
        limit: pagination.limit,
      };

      if (showArchived) {
        const response = await getArchivedProducts({
          search,
          page: pagination.page,
          limit: pagination.limit,
        });

        if (requestId === productRequestId.current) {
          setProducts(response.data);
          setPagination(response.pagination);
        }
      } else {
        params.status = status;
        params.product_type = productType;

        const response = await getProducts(params);

        if (requestId === productRequestId.current) {
          setProducts(response.data);
          setPagination(response.pagination);
        }
      }
    } catch (err) {
      if (requestId === productRequestId.current) setError(
        err instanceof Error
          ? err.message
          : "Unable to load products.",
      );
    } finally {
      if (requestId === productRequestId.current) setLoading(false);
    }
  }, [
    search,
    status,
    productType,
    showArchived,
    pagination.page,
    pagination.limit,
  ]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  /* ------------------------------------------------------------------------ */
  /* Search                                                                   */
  /* ------------------------------------------------------------------------ */

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setPagination((previous) => ({
      ...previous,
      page: 1,
    }));

    setSearch(searchInput.trim());
  }

  function clearSearch() {
    if (search) productRequestId.current++;
    setSearchInput("");
    setSearch("");

    setPagination((previous) => ({
      ...previous,
      page: 1,
    }));
  }

  /* ------------------------------------------------------------------------ */
  /* Filters                                                                  */
  /* ------------------------------------------------------------------------ */

  function handleStatusChange(value: ProductStatus) {
    setStatus(value);

    setPagination((previous) => ({
      ...previous,
      page: 1,
    }));
  }

  function handleProductTypeChange(value: "all" | ProductType) {
    setProductType(value);

    setPagination((previous) => ({
      ...previous,
      page: 1,
    }));
  }

  function handleArchivedToggle() {
    setShowArchived((previous) => !previous);

    setExpandedProducts(new Set());

    setPagination((previous) => ({
      ...previous,
      page: 1,
    }));
  }

  /* ------------------------------------------------------------------------ */
  /* Edit product                                                             */
  /* ------------------------------------------------------------------------ */

  async function handleEditProduct(product: Product) {
    try {
      setEditLoading(true);
      setError("");

      const response = await getProductById(product.id);

      setEditingProduct(response.data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load product for editing.",
      );
    } finally {
      setEditLoading(false);
    }
  }

  function handleProductSaved() {
    const wasEditing = editingProduct !== null;

    if (wasEditing) {
      const editedId = editingProduct.id;

      void getProductById(editedId).then(response => {
        setProductDetails(previous => ({ ...previous, [editedId]: response.data }));
      }).catch(err => setError(err instanceof Error ? err.message : "Unable to refresh product details."));

      setEditingProduct(null);
      setCreateDialogOpen(false);

      // Current filters and page remain unchanged.
      void loadProducts();
      return;
    }

    // After creating a product, return to the default product list.
    setCreateDialogOpen(false);
    setShowArchived(false);
    setStatus("active");
    setProductType("all");
    setSearch("");
    setSearchInput("");

    setExpandedProducts(new Set());

    setPagination((previous) => ({
      ...previous,
      page: 1,
    }));

    // The loadProducts effect runs after the filter state changes.
  }

  async function refreshEditedDetails() {
    if (!editingProduct) return;
    try {
      const response = await getProductById(editingProduct.id);
      setProductDetails(previous => ({ ...previous, [response.data.id]: response.data }));
      void loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to refresh product details.");
    }
  }

  function handleProductDialogClose() {
    setCreateDialogOpen(false);
    setEditingProduct(null);
  }

  /* ------------------------------------------------------------------------ */
  /* Expand and load product details                                          */
  /* ------------------------------------------------------------------------ */

  async function toggleProductDetails(productId: string) {
    const isExpanded = expandedProducts.has(productId);

    if (isExpanded) {
      setExpandedProducts((previous) => {
        const next = new Set(previous);
        next.delete(productId);
        return next;
      });

      return;
    }

    setExpandedProducts((previous) => {
      const next = new Set(previous);
      next.add(productId);
      return next;
    });

    if (productDetails[productId] || detailsLoading[productId]) {
      return;
    }

    try {
      setDetailsLoading((previous) => ({
        ...previous,
        [productId]: true,
      }));

      setDetailsErrors((previous) => ({
        ...previous,
        [productId]: "",
      }));

      const response = await getProductById(productId);

      setProductDetails((previous) => ({
        ...previous,
        [productId]: response.data,
      }));
    } catch (err) {
      setDetailsErrors((previous) => ({
        ...previous,
        [productId]:
          err instanceof Error
            ? err.message
            : "Unable to load product details.",
      }));
    } finally {
      setDetailsLoading((previous) => ({
        ...previous,
        [productId]: false,
      }));
    }
  }

  async function retryProductDetails(productId: string) {
    setProductDetails((previous) => {
      const next = { ...previous };
      delete next[productId];
      return next;
    });

    setDetailsErrors((previous) => ({
      ...previous,
      [productId]: "",
    }));

    try {
      setDetailsLoading((previous) => ({
        ...previous,
        [productId]: true,
      }));

      const response = await getProductById(productId);

      setProductDetails((previous) => ({
        ...previous,
        [productId]: response.data,
      }));
    } catch (err) {
      setDetailsErrors((previous) => ({
        ...previous,
        [productId]:
          err instanceof Error
            ? err.message
            : "Unable to load product details.",
      }));
    } finally {
      setDetailsLoading((previous) => ({
        ...previous,
        [productId]: false,
      }));
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Product actions                                                          */
  /* ------------------------------------------------------------------------ */

  async function handleProductAction(
    product: Product,
    action: "activate" | "deactivate" | "archive" | "restore",
  ) {
    const actionLabels = {
      activate: "activate",
      deactivate: "deactivate",
      archive: "archive",
      restore: "restore",
    };

    const confirmed = window.confirm(
      `Are you sure you want to ${actionLabels[action]} "${product.name}"?`,
    );

    if (!confirmed) return;

    try {
      setActionLoading(product.id);
      setError("");

      switch (action) {
        case "activate":
          await activateProduct(product.id);
          break;

        case "deactivate":
          await deactivateProduct(product.id);
          break;

        case "archive":
          await archiveProduct(product.id);
          break;

        case "restore":
          await restoreProduct(product.id);
          break;
      }

      setProductDetails((previous) => {
        const next = { ...previous };
        delete next[product.id];
        return next;
      });

      await loadProducts();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to ${actionLabels[action]} product.`,
      );
    } finally {
      setActionLoading(null);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Pagination                                                               */
  /* ------------------------------------------------------------------------ */

  function goToPage(page: number) {
    if (page < 1 || page > pagination.totalPages) return;

    setExpandedProducts(new Set());

    setPagination((previous) => ({
      ...previous,
      page,
    }));
  }

  /* ------------------------------------------------------------------------ */
  /* Render product columns                                                   */
  /* ------------------------------------------------------------------------ */

  const columnLabels = useMemo(
    () => ({
      product: "Product",
      brand: "Brand",
      category:
        productType === "MEDICINE"
          ? "Product Category"
          : "Category",
      department: "Department",
      variantCount: "Variants",
      status: "Status",
    }),
    [productType],
  );

  function renderProductCell(
    product: Product,
    column: ProductColumn,
  ) {
    switch (column) {
      case "product":
        return (
          <div>
            <div className="font-semibold text-gray-900">
              {product.name}
            </div>

            {product.description && (
              <div className="mt-1 max-w-xs truncate text-xs text-gray-500">
                {product.description}
              </div>
            )}

            <span
              className={`mt-1.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${getProductTypeStyle(
                product,
              )}`}
            >
              {getProductTypeLabel(product)}
            </span>
          </div>
        );

      case "brand":
        return (
          <span className="text-gray-700">
            {product.brand_name || "—"}
          </span>
        );

      case "category":
        return (
          <span className="text-gray-700">
            {product.category_name || "—"}
          </span>
        );

      case "department":
        return (
          <span className="text-gray-700">
            {product.department_name || "—"}
          </span>
        );

      case "variantCount":
        return (
          <span className="inline-flex min-w-8 justify-center rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">
            {product.variant_count ?? 0}
          </span>
        );

      case "status":
        return (
          <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${getStatusStyle(
              product.is_active,
            )}`}
          >
            {product.is_active ? "Active" : "Inactive"}
          </span>
        );

      default:
        return "—";
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Render                                                                   */
  /* ------------------------------------------------------------------------ */

  return (
    <div className="space-y-6">
      {/* Page header */}

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Package size={25} className="text-emerald-600" />

            <h1 className="text-2xl font-bold text-gray-900">
              Products
            </h1>
          </div>

          <p className="mt-1 text-sm text-gray-500">
            Manage medicines and general store products.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadProducts()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingProduct(null);
              setCreateDialogOpen(true);
            }}
            disabled={showArchived}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus size={18} />
            Add Product
          </button>
        </div>
      </div>

      {/* Error message */}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0" />

          <div className="flex-1">{error}</div>

          <button
            type="button"
            onClick={() => setError("")}
            className="font-medium hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search and filters */}

      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <form
          onSubmit={handleSearch}
          className="flex flex-col gap-3 lg:flex-row"
        >
          <div className="relative flex-1">
            <Search
              size={18}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />

            <input
              type="search"
              value={searchInput}
              onChange={(event) => {
                const value = event.target.value;
                const nextSearch = value.trim();
                setSearchInput(value);
                if (nextSearch !== search) {
                  productRequestId.current++;
                  setSearch(nextSearch);
                  setPagination((previous) => ({ ...previous, page: 1 }));
                }
              }}
              placeholder="Search by product name, brand, SKU or barcode..."
              className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </div>

          <button
            type="submit"
            className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-gray-800"
          >
            Search
          </button>

            <button
              type="button"
              onClick={clearSearch}
              className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
            >
              Clear
            </button>
        </form>

        <div className="mt-4 flex flex-col justify-between gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-3">
            {!showArchived && (
              <>
                <select
                  id="product-status"
                  value={status}
                  onChange={(event) =>
                    handleStatusChange(
                      event.target.value as ProductStatus,
                    )
                  }
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none focus:border-emerald-500"
                  aria-label="Product status"
                >
                  <option value="active">Active Products</option>
                  <option value="inactive">Inactive Products</option>
                  <option value="all">All Products</option>
                </select>

                <select
                  id="product-type"
                  value={productType}
                  onChange={(event) =>
                    handleProductTypeChange(
                      event.target.value as "all" | ProductType,
                    )
                  }
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none focus:border-emerald-500"
                  aria-label="Product type"
                >
                  <option value="all">All Types</option>
                  <option value="MEDICINE">Medicines</option>
                  <option value="GENERAL">General Products</option>
                </select>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!showArchived && (
              <details className="group relative">
                <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50">
                  <Settings2 size={16} />
                  Columns
                  <ChevronDown
                    size={14}
                    className="transition group-open:rotate-180"
                  />
                </summary>

                <div className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-gray-200 bg-white p-3 shadow-xl">
                  <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">
                        Visible columns
                      </p>
                      <p className="text-xs text-gray-500">
                        {preferenceKey === "all"
                          ? "All product types"
                          : preferenceKey === "medicine"
                            ? "Medicine columns"
                            : "General product columns"}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={resetColumns}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Reset
                    </button>
                  </div>

                  <div className="mt-3 space-y-3">
                    {availableColumns.map((column) => (
                      <label
                        key={column.id}
                        className="flex cursor-pointer items-center gap-2 text-sm text-gray-700"
                      >
                        <input
                          type="checkbox"
                          checked={visibleColumns.includes(column.id)}
                          disabled={column.id === "product"}
                          onChange={() => toggleColumn(column.id)}
                          className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                        />

                        {column.label}

                        {column.id === "product" && (
                          <span className="ml-auto text-[10px] text-gray-400">
                            Required
                          </span>
                        )}
                      </label>
                    ))}
                  </div>

                  <p className="mt-3 border-t border-gray-100 pt-2 text-[11px] text-gray-400">
                    Your choices are saved on this computer.
                  </p>
                </div>
              </details>
            )}

            <button
              type="button"
              onClick={handleArchivedToggle}
              className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition ${
                showArchived
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {showArchived ? (
                <>
                  <RotateCcw size={16} />
                  Back to Products
                </>
              ) : (
                <>
                  <Archive size={16} />
                  Archived Products
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Product table */}

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <div>
            <h2 className="font-semibold text-gray-900">
              {showArchived ? "Archived Products" : "Product List"}
            </h2>

            <p className="mt-1 text-xs text-gray-500">
              {pagination.total} product
              {pagination.total === 1 ? "" : "s"} found
            </p>
          </div>

          {loading && (
            <span className="text-xs text-gray-500">
              Loading...
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-212.5 text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
              <tr>
                <th className="w-12 px-4 py-3">
                  <span className="sr-only">Expand</span>
                </th>

                {visibleColumns.map((column) => (
                  <th
                    key={column}
                    className="px-5 py-3 font-semibold"
                  >
                    {columnLabels[column]}
                  </th>
                ))}

                <th className="px-5 py-3 text-right font-semibold">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length + 2}
                    className="px-5 py-16 text-center text-gray-500"
                  >
                    <RefreshCw
                      size={22}
                      className="mx-auto mb-3 animate-spin text-emerald-600"
                    />
                    Loading products...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleColumns.length + 2}
                    className="px-5 py-16 text-center"
                  >
                    <Package
                      size={34}
                      className="mx-auto mb-3 text-gray-300"
                    />

                    <p className="font-medium text-gray-700">
                      No products found
                    </p>

                    <p className="mt-1 text-sm text-gray-500">
                      {showArchived
                        ? "There are no archived products."
                        : "Add your first product to get started."}
                    </p>
                  </td>
                </tr>
              ) : (
                products.map((product) => {
                  const expanded = expandedProducts.has(product.id);
                  const detail = productDetails[product.id];
                  const detailIsLoading = detailsLoading[product.id];
                  const detailError = detailsErrors[product.id];

                  return (
                    <Fragment key={product.id}>
                      <tr
                        className={`transition hover:bg-gray-50 ${
                          expanded ? "bg-emerald-50/30" : ""
                        }`}
                      >
                        <td className="px-4 py-4">
                          <button
                            type="button"
                            onClick={() =>
                              void toggleProductDetails(product.id)
                            }
                            title={
                              expanded
                                ? "Collapse product details"
                                : "Expand product details"
                            }
                            aria-expanded={expanded}
                            className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
                          >
                            {expanded ? (
                              <ChevronUp size={17} />
                            ) : (
                              <ChevronDown size={17} />
                            )}
                          </button>
                        </td>

                        {visibleColumns.map((column) => (
                          <td
                            key={column}
                            className="px-5 py-4"
                          >
                            {renderProductCell(product, column)}
                          </td>
                        ))}

                        <td className="px-5 py-4">
                          <div className="flex justify-end gap-1">
                            {showArchived ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleProductAction(
                                    product,
                                    "restore",
                                  )
                                }
                                disabled={actionLoading === product.id}
                                title="Restore product"
                                className="rounded-lg p-2 text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-40"
                              >
                                <RotateCcw size={17} />
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleEditProduct(product)
                                  }
                                  disabled={
                                    editLoading ||
                                    actionLoading === product.id
                                  }
                                  title="Edit product"
                                  className="rounded-lg p-2 text-blue-700 transition hover:bg-blue-50 disabled:opacity-40"
                                >
                                  <Pencil size={17} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleProductAction(
                                      product,
                                      product.is_active
                                        ? "deactivate"
                                        : "activate",
                                    )
                                  }
                                  disabled={actionLoading === product.id}
                                  title={
                                    product.is_active
                                      ? "Deactivate product"
                                      : "Activate product"
                                  }
                                  className={`rounded-lg p-2 transition disabled:opacity-40 ${
                                    product.is_active
                                      ? "text-amber-700 hover:bg-amber-50"
                                      : "text-emerald-700 hover:bg-emerald-50"
                                  }`}
                                >
                                  <Power size={17} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleProductAction(
                                      product,
                                      "archive",
                                    )
                                  }
                                  disabled={actionLoading === product.id}
                                  title="Archive product"
                                  className="rounded-lg p-2 text-red-600 transition hover:bg-red-50 disabled:opacity-40"
                                >
                                  <Archive size={17} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Expandable details row */}

                      {expanded && (
                        <tr className="bg-gray-50/80">
                          <td
                            colSpan={visibleColumns.length + 2}
                            className="px-5 py-5"
                          >
                            {detailIsLoading ? (
                              <div className="flex items-center justify-center gap-2 py-8 text-sm text-gray-500">
                                <RefreshCw
                                  size={18}
                                  className="animate-spin text-emerald-600"
                                />
                                Loading product details...
                              </div>
                            ) : detailError ? (
                              <div className="flex flex-col items-center gap-3 py-6">
                                <p className="text-sm text-red-600">
                                  {detailError}
                                </p>

                                <button
                                  type="button"
                                  onClick={() =>
                                    void retryProductDetails(product.id)
                                  }
                                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                                >
                                  Try again
                                </button>
                              </div>
                            ) : detail ? (
                              <div className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <h3 className="font-semibold text-gray-900">
                                      Product details
                                    </h3>

                                    <p className="text-xs text-gray-500">
                                      {detail.name} ·{" "}
                                      {detail.variants?.length ?? 0} variant(s)
                                    </p>
                                  </div>

                                  <span className="text-xs text-gray-400">
                                    Details loaded on demand
                                  </span>
                                </div>

                                {!detail.variants?.length ? (
                                  <div className="rounded-lg border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-500">
                                    No variants found for this product.
                                  </div>
                                ) : (
                                  <div className="space-y-4">
                                    {detail.variants.map((variant) => {
                                      const purchaseUnits =
                                        getPurchaseUnits(variant);

                                      const saleUnits =
                                        getSaleUnits(variant);

                                      return (
                                        <div
                                          key={variant.id}
                                          className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
                                        >
                                          {/* Variant heading */}

                                          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                                            <div>
                                              <div className="flex flex-wrap items-center gap-2">
                                                <Box
                                                  size={17}
                                                  className="text-emerald-600"
                                                />

                                                <h4 className="font-semibold text-gray-900">
                                                  {variant.variant_name}
                                                </h4>

                                                <span
                                                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${getStatusStyle(
                                                    variant.is_active,
                                                  )}`}
                                                >
                                                  {variant.is_active
                                                    ? "Active"
                                                    : "Inactive"}
                                                </span>
                                              </div>

                                              <p className="mt-1 text-xs text-gray-500">
                                                SKU:{" "}
                                                <span className="font-semibold text-gray-800">
                                                  {variant.sku_code || "—"}
                                                </span>
                                              </p>
                                            </div>

                                            <div className="text-xs text-gray-500">
                                              Tracking:{" "}
                                              <span className="font-medium text-gray-800">
                                                {getTrackingPolicyLabel(
                                                  variant.tracking_policy,
                                                )}
                                              </span>
                                            </div>
                                          </div>

                                          {/* Medicine details */}

                                          {detail.product_type === "MEDICINE" &&
                                            variant.medicine && (
                                              <div className="mt-4 rounded-lg bg-blue-50/70 p-3">
                                                <h5 className="mb-3 text-xs font-semibold uppercase tracking-wide text-blue-800">
                                                  Medicine information
                                                </h5>

                                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                                  <DetailField
                                                    label="Generic name"
                                                    value={
                                                      variant.medicine.generic_name
                                                    }
                                                  />

                                                  <DetailField
                                                    label="Strength"
                                                    value={
                                                      variant.medicine.strength
                                                    }
                                                  />

                                                  <DetailField
                                                    label="Dosage form"
                                                    value={
                                                      variant.medicine.dosage_form
                                                    }
                                                  />

                                                  <DetailField
                                                    label="Manufacturer"
                                                    value={
                                                      variant.medicine.manufacturer
                                                    }
                                                  />

                                                  <DetailField
                                                    label="Medicine category"
                                                    value={
                                                      variant.medicine.category
                                                    }
                                                  />

                                                  <DetailField
                                                    label="Medicine product code"
                                                    value={
                                                      variant.medicine.product_code
                                                    }
                                                  />
                                                </div>
                                              </div>
                                            )}

                                          {/* General product attributes */}

                                          {detail.product_type === "GENERAL" &&
                                            variant.attributes?.length > 0 && (
                                              <div className="mt-4">
                                                <h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                                                  Product attributes
                                                </h5>

                                                <div className="flex flex-wrap gap-2">
                                                  {variant.attributes.map(
                                                    (attribute) => (
                                                      <span
                                                        key={
                                                          attribute.attribute_definition_id
                                                        }
                                                        className="rounded-lg bg-purple-50 px-3 py-2 text-xs text-purple-800"
                                                      >
                                                        <span className="font-semibold">
                                                          {attribute.name}:
                                                        </span>{" "}
                                                        {attribute.value_text}
                                                      </span>
                                                    ),
                                                  )}
                                                </div>
                                              </div>
                                            )}

                                          {/* Barcodes */}

                                          <div className="mt-4">
                                            <h5 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                                              <Barcode size={14} />
                                              Barcodes
                                            </h5>

                                            {variant.barcodes?.length ? (
                                              <div className="flex flex-wrap gap-2">
                                                {variant.barcodes.map(
                                                  (barcode) => (
                                                    <div
                                                      key={barcode.id}
                                                      className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2"
                                                    >
                                                      <span className="font-mono text-xs font-semibold text-gray-800">
                                                        {barcode.barcode_value}
                                                      </span>

                                                      <span className="text-[10px] text-gray-500">
                                                        {barcode.barcode_type}
                                                      </span>

                                                      {barcode.is_primary && (
                                                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                                                          Primary
                                                        </span>
                                                      )}
                                                    </div>
                                                  ),
                                                )}
                                              </div>
                                            ) : (
                                              <p className="text-xs text-gray-400">
                                                No barcode assigned.
                                              </p>
                                            )}
                                          </div>

                                          {/* Units */}

                                          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                                            <UnitList
                                              title="Purchase units"
                                              units={purchaseUnits}
                                            />

                                            <UnitList
                                              title="Sale units"
                                              units={saleUnits}
                                            />
                                          </div>

                                          {/* Base unit */}

                                          <div className="mt-3 text-xs text-gray-500">
                                            Base unit:{" "}
                                            <span className="font-medium text-gray-800">
                                              {variant.units?.find(
                                                (unit) =>
                                                  unit.unit_id ===
                                                  variant.base_unit_id,
                                              )?.name ?? "—"}
                                            </span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}

        {!loading && products.length > 0 && (
          <div className="flex flex-col justify-between gap-3 border-t border-gray-200 px-5 py-4 sm:flex-row sm:items-center">
            <p className="text-sm text-gray-500">
              Showing{" "}
              {(pagination.page - 1) * pagination.limit + 1}
              {"–"}
              {Math.min(
                pagination.page * pagination.limit,
                pagination.total,
              )}{" "}
              of {pagination.total}
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => goToPage(pagination.page - 1)}
                disabled={pagination.page <= 1}
                className="rounded-lg border border-gray-300 p-2 text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft size={18} />
              </button>

              <span className="px-2 text-sm text-gray-600">
                Page {pagination.page} of{" "}
                {Math.max(pagination.totalPages, 1)}
              </span>

              <button
                type="button"
                onClick={() => goToPage(pagination.page + 1)}
                disabled={
                  pagination.page >= pagination.totalPages
                }
                className="rounded-lg border border-gray-300 p-2 text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Product creation and editing dialog */}

<ProductFormDialog
key={editingProduct?.id ?? "new-product"}
open={createDialogOpen || editingProduct !== null}
product={editingProduct}
onClose={handleProductDialogClose}
onCreated={handleProductSaved}
onVariantChanged={() => { void refreshEditedDetails(); }}
/>6
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Small detail components                                                    */
/* -------------------------------------------------------------------------- */

function DetailField({
  label,
  value,
}: {
  label: string;
  value?: string | null;
}) {
  return (
    <div>
      <p className="text-[11px] text-gray-500">{label}</p>
      <p className="mt-0.5 text-sm font-medium text-gray-900">
        {value || "—"}
      </p>
    </div>
  );
}

function UnitList({
  title,
  units,
}: {
  title: string;
  units: ProductVariant["units"];
}) {
  return (
    <div>
      <h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
        {title}
      </h5>

      {units.length ? (
        <div className="flex flex-wrap gap-2">
          {units.map((unit) => (
            <div
              key={`${unit.unit_id}-${title}`}
              className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2"
            >
              <p className="text-xs font-semibold text-gray-800">
                {unit.name || unit.code || unit.unit_id}
              </p>

              <p className="mt-0.5 text-[10px] text-gray-500">
                <span title={`Exact conversion: ${unit.conversion_factor}`}>Conversion: {Number(unit.conversion_factor).toFixed(2)}</span>
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-gray-400">No units configured.</p>
      )}
    </div>
  );
}
