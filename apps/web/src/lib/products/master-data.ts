
import { apiRequest } from "@/lib/api/client";

/* -------------------------------------------------------------------------- */
/* API response types                                                          */
/* -------------------------------------------------------------------------- */

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface ListResponse<T> {
  success: true;
  data: T[];
  pagination: Pagination;
}

/* -------------------------------------------------------------------------- */
/* Master-data types                                                           */
/* -------------------------------------------------------------------------- */

export interface MasterOption {
  id: string;
  name: string;
  is_active?: boolean;
}

export interface DepartmentOption extends MasterOption {
  code: string;
}

export interface ProductCategoryOption extends MasterOption {
  department_id: string;
  parent_id: string | null;
  code: string | null;
  description?: string | null;
}

export interface BrandOption extends MasterOption {
  description?: string | null;
}

export interface UnitOption {
  id: string;
  code: string;
  name: string;
  symbol: string | null;
  allows_fraction: boolean;
  is_active: boolean;
}

export type AttributeDataType =
  | "TEXT"
  | "NUMBER"
  | "BOOLEAN"
  | "DATE";

export interface ProductAttributeOption {
  id: string;
  category_id: string | null;
  name: string;
  data_type: AttributeDataType;
  unit_label: string | null;
  is_required: boolean;
}

export interface ProductFormMasterData {
  departments: DepartmentOption[];
  categories: ProductCategoryOption[];
  brands: BrandOption[];
  units: UnitOption[];
  attributes: ProductAttributeOption[];
  genericNames: MasterOption[];
  strengths: MasterOption[];
  dosageForms: MasterOption[];
  manufacturers: MasterOption[];
  medicineCategories: MasterOption[];
}

/* -------------------------------------------------------------------------- */
/* Query helper                                                                */
/* -------------------------------------------------------------------------- */

function buildQuery(
  params: Record<string, string | number>,
): string {
  const query = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    query.set(key, String(value));
  });

  return query.toString();
}

/* -------------------------------------------------------------------------- */
/* Generic list request                                                        */
/* -------------------------------------------------------------------------- */

async function getList<T>(endpoint: string): Promise<T[]> {
  const response = await apiRequest<ListResponse<T>>(endpoint);

  return response.data;
}

/* -------------------------------------------------------------------------- */
/* Product master data                                                         */
/* -------------------------------------------------------------------------- */

export async function getDepartments(): Promise<DepartmentOption[]> {
  return getList<DepartmentOption>(
    `/api/departments?${buildQuery({
      status: "active",
      page: 1,
      limit: 100,
    })}`,
  );
}

export async function getProductCategories(
  departmentId?: string,
): Promise<ProductCategoryOption[]> {
  const params: Record<string, string | number> = {
    status: "active",
    level: "all",
    page: 1,
    limit: 100,
  };

  if (departmentId) {
    params.department_id = departmentId;
  }

  return getList<ProductCategoryOption>(
    `/api/product-categories?${buildQuery(params)}`,
  );
}

export async function getBrands(): Promise<BrandOption[]> {
  return getList<BrandOption>(
    `/api/brands?${buildQuery({
      status: "active",
      page: 1,
      limit: 100,
    })}`,
  );
}

export async function getUnits(): Promise<UnitOption[]> {
  return getList<UnitOption>(
    `/api/units?${buildQuery({
      status: "active",
      page: 1,
      limit: 100,
    })}`,
  );
}

export async function getProductAttributes(): Promise<
  ProductAttributeOption[]
> {
  return getList<ProductAttributeOption>(
    `/api/product-attributes?${buildQuery({
      scope: "all",
      page: 1,
      limit: 100,
    })}`,
  );
}

/* -------------------------------------------------------------------------- */
/* Medicine master data                                                        */
/* -------------------------------------------------------------------------- */

export async function getGenericNames(): Promise<MasterOption[]> {
  return getList<MasterOption>(
    `/api/generic-names?${buildQuery({
      search: "",
      page: 1,
      limit: 100,
    })}`,
  );
}

export async function getMedicineStrengths(): Promise<MasterOption[]> {
  return getList<MasterOption>(
    `/api/medicine-strengths?${buildQuery({
      search: "",
      page: 1,
      limit: 100,
    })}`,
  );
}

export async function getDosageForms(): Promise<MasterOption[]> {
  return getList<MasterOption>(
    `/api/dosage-forms?${buildQuery({
      search: "",
      page: 1,
      limit: 100,
    })}`,
  );
}

export async function getManufacturers(): Promise<MasterOption[]> {
  return getList<MasterOption>(
    `/api/manufacturers?${buildQuery({
      search: "",
      page: 1,
      limit: 100,
    })}`,
  );
}

export async function getMedicineCategories(): Promise<MasterOption[]> {
  return getList<MasterOption>(
    `/api/medicine-categories?${buildQuery({
      search: "",
      page: 1,
      limit: 100,
    })}`,
  );
}

/* -------------------------------------------------------------------------- */
/* Load all form master data                                                   */
/* -------------------------------------------------------------------------- */

export async function getProductFormMasterData(): Promise<ProductFormMasterData> {
  const [
    departments,
    categories,
    brands,
    units,
    attributes,
    genericNames,
    strengths,
    dosageForms,
    manufacturers,
    medicineCategories,
  ] = await Promise.all([
    getDepartments(),
    getProductCategories(),
    getBrands(),
    getUnits(),
    getProductAttributes(),
    getGenericNames(),
    getMedicineStrengths(),
    getDosageForms(),
    getManufacturers(),
    getMedicineCategories(),
  ]);

  return {
    departments,
    categories,
    brands,
    units,
    attributes,
    genericNames,
    strengths,
    dosageForms,
    manufacturers,
    medicineCategories,
  };
}
