
import { apiRequest } from "@/lib/api/client";

// ==================================================
// Shared types
// ==================================================

export interface MasterDataRecord {
  id: string;
  name: string;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface MasterDataPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface MasterDataListResponse<T> {
  success: boolean;
  data: T[];
  pagination: MasterDataPagination;
}

export interface MasterDataResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface MasterDataActionResponse {
  success: boolean;
  message?: string;
}

export interface MasterDataListParams {
  search?: string;
  page?: number;
  limit?: number;
  status?: "all" | "active" | "inactive";
}

function buildQuery(params: MasterDataListParams = {}) {
  const query = new URLSearchParams();

  query.set("search", params.search ?? "");
  query.set("page", String(params.page ?? 1));
  query.set("limit", String(params.limit ?? 20));

  if (params.status) {
    query.set("status", params.status);
  }

  return query.toString();
}

function listRequest<T>(
  endpoint: string,
  params?: MasterDataListParams,
) {
  return apiRequest<MasterDataListResponse<T>>(
    `${endpoint}?${buildQuery(params)}`,
  );
}

function archivedListRequest<T>(
  endpoint: string,
  params?: MasterDataListParams,
) {
  return apiRequest<MasterDataListResponse<T>>(
    `${endpoint}/archived?${buildQuery(params)}`,
  );
}

function createRequest<T>(endpoint: string, payload: object) {
  return apiRequest<MasterDataResponse<T>>(endpoint, {
    method: "POST",
    body: payload,
  });
}

function updateRequest<T>(
  endpoint: string,
  id: string,
  payload: object,
) {
  return apiRequest<MasterDataResponse<T>>(
    `${endpoint}/${id}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

function actionRequest(endpoint: string, id: string) {
  return apiRequest<MasterDataActionResponse>(
    `${endpoint}/${id}`,
    { method: "DELETE" },
  );
}

function patchActionRequest(endpoint: string, id: string, action: string) {
  return apiRequest<MasterDataActionResponse>(
    `${endpoint}/${id}/${action}`,
    { method: "PATCH" },
  );
}

// ==================================================
// Departments
// ==================================================

export interface DepartmentInput {
  code: string;
  name: string;
  description?: string | null;
}

export interface DepartmentRecord extends MasterDataRecord {
  code: string;
  description?: string | null;
}

const DEPARTMENTS = "/api/departments";

export const getDepartments = (params?: MasterDataListParams) =>
  listRequest<DepartmentRecord>(DEPARTMENTS, params);

export const getArchivedDepartments = (params?: MasterDataListParams) =>
  archivedListRequest<DepartmentRecord>(DEPARTMENTS, params);

export const createDepartment = (data: DepartmentInput) =>
  createRequest<DepartmentRecord>(DEPARTMENTS, data);

export const updateDepartment = (id: string, data: DepartmentInput) =>
  updateRequest<DepartmentRecord>(DEPARTMENTS, id, data);

export const activateDepartment = (id: string) =>
  patchActionRequest(DEPARTMENTS, id, "activate");

export const deactivateDepartment = (id: string) =>
  patchActionRequest(DEPARTMENTS, id, "deactivate");

export const deleteDepartment = (id: string) =>
  actionRequest(DEPARTMENTS, id);

export const restoreDepartment = (id: string) =>
  patchActionRequest(DEPARTMENTS, id, "restore");

// ==================================================
// Product Categories
// ==================================================

export interface ProductCategoryRecord extends MasterDataRecord {
  department_id: string;
  product_type: "GENERAL" | "MEDICINE" | "BOTH";
  parent_id?: string | null;
  code?: string | null;
  description?: string | null;
}

export interface ProductCategoryInput {
  department_id: string;
  product_type?: "GENERAL" | "MEDICINE" | "BOTH";
  parent_id?: string | null;
  code?: string | null;
  name: string;
  description?: string | null;
  attributes?: Array<{name:string;data_type:"TEXT"|"NUMBER"|"BOOLEAN"|"DATE";unit_label:string|null;is_required:boolean}>;
}

export interface ProductCategoryListParams extends MasterDataListParams {
  department_id?: string;
  level?: "all" | "root" | "child";
}

const CATEGORIES = "/api/product-categories";

function categoryQuery(params?: ProductCategoryListParams) {
  const query = new URLSearchParams(buildQuery(params));
  query.set("level", params?.level ?? "all");

  if (params?.department_id) {
    query.set("department_id", params.department_id);
  }

  return query.toString();
}

export const getProductCategories = (params?: ProductCategoryListParams) =>
  apiRequest<MasterDataListResponse<ProductCategoryRecord>>(
    `${CATEGORIES}?${categoryQuery(params)}`,
  );

export const getArchivedProductCategories = (
  params?: ProductCategoryListParams,
) =>
  apiRequest<MasterDataListResponse<ProductCategoryRecord>>(
    `${CATEGORIES}/archived?${categoryQuery(params)}`,
  );

export const createProductCategory = (data: ProductCategoryInput) =>
  createRequest<ProductCategoryRecord>(CATEGORIES, data);

export const updateProductCategory = (
  id: string,
  data: ProductCategoryInput,
) => updateRequest<ProductCategoryRecord>(CATEGORIES, id, data);

export const activateProductCategory = (id: string) =>
  patchActionRequest(CATEGORIES, id, "activate");

export const deactivateProductCategory = (id: string) =>
  patchActionRequest(CATEGORIES, id, "deactivate");

export const deleteProductCategory = (id: string) =>
  actionRequest(CATEGORIES, id);

export const restoreProductCategory = (id: string) =>
  patchActionRequest(CATEGORIES, id, "restore");

// ==================================================
// Brands
// ==================================================

export interface BrandRecord extends MasterDataRecord {
  description?: string | null;
  product_type: "GENERAL" | "MEDICINE" | "BOTH";
}

export interface BrandInput {
  name: string;
  description?: string | null;
  product_type?: "GENERAL" | "MEDICINE" | "BOTH";
}

const BRANDS = "/api/brands";

export const getBrands = (params?: MasterDataListParams) =>
  listRequest<BrandRecord>(BRANDS, params);

export const getArchivedBrands = (params?: MasterDataListParams) =>
  archivedListRequest<BrandRecord>(BRANDS, params);

export const createBrand = (data: BrandInput) =>
  createRequest<BrandRecord>(BRANDS, data);

export const updateBrand = (id: string, data: BrandInput) =>
  updateRequest<BrandRecord>(BRANDS, id, data);

export const activateBrand = (id: string) =>
  patchActionRequest(BRANDS, id, "activate");

export const deactivateBrand = (id: string) =>
  patchActionRequest(BRANDS, id, "deactivate");

export const deleteBrand = (id: string) =>
  actionRequest(BRANDS, id);

export const restoreBrand = (id: string) =>
  patchActionRequest(BRANDS, id, "restore");

// ==================================================
// Units
// ==================================================

export interface UnitRecord extends MasterDataRecord {
  code: string;
  symbol?: string | null;
  allows_fraction: boolean;
}

export interface UnitInput {
  code: string;
  name: string;
  symbol?: string | null;
  allows_fraction?: boolean;
}

const UNITS = "/api/units";

export const getUnits = (params?: MasterDataListParams) =>
  listRequest<UnitRecord>(UNITS, params);

export const getArchivedUnits = (params?: MasterDataListParams) =>
  archivedListRequest<UnitRecord>(UNITS, params);

export const createUnit = (data: UnitInput) =>
  createRequest<UnitRecord>(UNITS, data);

export const updateUnit = (id: string, data: UnitInput) =>
  updateRequest<UnitRecord>(UNITS, id, data);

export const activateUnit = (id: string) =>
  patchActionRequest(UNITS, id, "activate");

export const deactivateUnit = (id: string) =>
  patchActionRequest(UNITS, id, "deactivate");

export const deleteUnit = (id: string) =>
  actionRequest(UNITS, id);

export const restoreUnit = (id: string) =>
  patchActionRequest(UNITS, id, "restore");

// ==================================================
// Product Attributes
// No is_active column: no activate/deactivate actions.
// ==================================================

export type AttributeDataType = "TEXT" | "NUMBER" | "BOOLEAN" | "DATE";

export interface ProductAttributeRecord extends MasterDataRecord {
  category_id?: string | null;
  data_type: AttributeDataType;
  unit_label?: string | null;
  is_required: boolean;
}

export interface ProductAttributeInput {
  category_id?: string | null;
  name: string;
  data_type: AttributeDataType;
  unit_label?: string | null;
  is_required?: boolean;
}

export interface ProductAttributeListParams {
  search?: string;
  scope?: "all" | "global" | "category";
  category_id?: string;
  page?: number;
  limit?: number;
}

const ATTRIBUTES = "/api/product-attributes";

function attributeQuery(params?: ProductAttributeListParams) {
  const query = new URLSearchParams();

  query.set("scope", params?.scope ?? "all");
  query.set("page", String(params?.page ?? 1));
  query.set("limit", String(params?.limit ?? 20));

  if (params?.search) query.set("search", params.search);
  if (params?.category_id) {
    query.set("category_id", params.category_id);
  }

  return query.toString();
}

export const getProductAttributes = (params?: ProductAttributeListParams) =>
  apiRequest<MasterDataListResponse<ProductAttributeRecord>>(
    `${ATTRIBUTES}?${attributeQuery(params)}`,
  );

export const getArchivedProductAttributes = (
  params?: ProductAttributeListParams,
) =>
  apiRequest<MasterDataListResponse<ProductAttributeRecord>>(
    `${ATTRIBUTES}/archived?${attributeQuery(params)}`,
  );

export const createProductAttribute = (data: ProductAttributeInput) =>
  createRequest<ProductAttributeRecord>(ATTRIBUTES, data);

export const updateProductAttribute = (
  id: string,
  data: ProductAttributeInput,
) => updateRequest<ProductAttributeRecord>(ATTRIBUTES, id, data);

export const deleteProductAttribute = (id: string) =>
  actionRequest(ATTRIBUTES, id);

export const restoreProductAttribute = (id: string) =>
  patchActionRequest(ATTRIBUTES, id, "restore");

// ==================================================
// Medicine-specific master data
// These list schemas accept search, page and limit.
// ==================================================

export interface MedicineMasterInput {
  name: string;
}

function medicineList<T>(
  endpoint: string,
  params?: MasterDataListParams,
) {
  return listRequest<T>(endpoint, {
    search: params?.search,
    page: params?.page,
    limit: params?.limit,
  });
}

function medicineDeletedList<T>(
  endpoint: string,
  params?: MasterDataListParams,
) {
  return apiRequest<MasterDataListResponse<T>>(
    `${endpoint}/deleted?${buildQuery(params)}`,
  );
}

function medicineCreate<T>(endpoint: string, data: MedicineMasterInput) {
  return createRequest<T>(endpoint, data);
}

function medicineUpdate<T>(
  endpoint: string,
  id: string,
  data: MedicineMasterInput,
) {
  return updateRequest<T>(endpoint, id, data);
}

function medicineDelete(endpoint: string, id: string) {
  return actionRequest(endpoint, id);
}

function medicinePatchAction(endpoint: string, id: string, action: string) {
  return patchActionRequest(endpoint, id, action);
}

// Generic Names

const GENERIC_NAMES = "/api/generic-names";

export const getGenericNames = (params?: MasterDataListParams) =>
  medicineList<MasterDataRecord>(GENERIC_NAMES, params);

export const getDeletedGenericNames = (params?: MasterDataListParams) =>
  medicineDeletedList<MasterDataRecord>(GENERIC_NAMES, params);

export const createGenericName = (data: MedicineMasterInput) =>
  medicineCreate<MasterDataRecord>(GENERIC_NAMES, data);

export const updateGenericName = (
  id: string,
  data: MedicineMasterInput,
) => medicineUpdate<MasterDataRecord>(GENERIC_NAMES, id, data);

export const activateGenericName = (id: string) =>
  medicinePatchAction(GENERIC_NAMES, id, "activate");

export const deactivateGenericName = (id: string) =>
  medicinePatchAction(GENERIC_NAMES, id, "deactivate");

export const deleteGenericName = (id: string) =>
  medicineDelete(GENERIC_NAMES, id);

export const restoreGenericName = (id: string) =>
  medicinePatchAction(GENERIC_NAMES, id, "restore");

// Medicine Strengths

const STRENGTHS = "/api/medicine-strengths";

export const getMedicineStrengths = (params?: MasterDataListParams) =>
  medicineList<MasterDataRecord>(STRENGTHS, params);

export const getDeletedMedicineStrengths = (
  params?: MasterDataListParams,
) => medicineDeletedList<MasterDataRecord>(STRENGTHS, params);

export const createMedicineStrength = (data: MedicineMasterInput) =>
  medicineCreate<MasterDataRecord>(STRENGTHS, data);

export const updateMedicineStrength = (
  id: string,
  data: MedicineMasterInput,
) => medicineUpdate<MasterDataRecord>(STRENGTHS, id, data);

export const activateMedicineStrength = (id: string) =>
  medicinePatchAction(STRENGTHS, id, "activate");

export const deactivateMedicineStrength = (id: string) =>
  medicinePatchAction(STRENGTHS, id, "deactivate");

export const deleteMedicineStrength = (id: string) =>
  medicineDelete(STRENGTHS, id);

export const restoreMedicineStrength = (id: string) =>
  medicinePatchAction(STRENGTHS, id, "restore");

// Dosage Forms

const DOSAGE_FORMS = "/api/dosage-forms";

export const getDosageForms = (params?: MasterDataListParams) =>
  medicineList<MasterDataRecord>(DOSAGE_FORMS, params);

export const getDeletedDosageForms = (params?: MasterDataListParams) =>
  medicineDeletedList<MasterDataRecord>(DOSAGE_FORMS, params);

export const createDosageForm = (data: MedicineMasterInput) =>
  medicineCreate<MasterDataRecord>(DOSAGE_FORMS, data);

export const updateDosageForm = (
  id: string,
  data: MedicineMasterInput,
) => medicineUpdate<MasterDataRecord>(DOSAGE_FORMS, id, data);

export const activateDosageForm = (id: string) =>
  medicinePatchAction(DOSAGE_FORMS, id, "activate");

export const deactivateDosageForm = (id: string) =>
  medicinePatchAction(DOSAGE_FORMS, id, "deactivate");

export const deleteDosageForm = (id: string) =>
  medicineDelete(DOSAGE_FORMS, id);

export const restoreDosageForm = (id: string) =>
  medicinePatchAction(DOSAGE_FORMS, id, "restore");

// Manufacturers

const MANUFACTURERS = "/api/manufacturers";

export const getManufacturers = (params?: MasterDataListParams) =>
  medicineList<MasterDataRecord>(MANUFACTURERS, params);

export const getDeletedManufacturers = (params?: MasterDataListParams) =>
  medicineDeletedList<MasterDataRecord>(MANUFACTURERS, params);

export const createManufacturer = (data: MedicineMasterInput) =>
  medicineCreate<MasterDataRecord>(MANUFACTURERS, data);

export const updateManufacturer = (
  id: string,
  data: MedicineMasterInput,
) => medicineUpdate<MasterDataRecord>(MANUFACTURERS, id, data);

export const activateManufacturer = (id: string) =>
  medicinePatchAction(MANUFACTURERS, id, "activate");

export const deactivateManufacturer = (id: string) =>
  medicinePatchAction(MANUFACTURERS, id, "deactivate");

export const deleteManufacturer = (id: string) =>
  medicineDelete(MANUFACTURERS, id);

export const restoreManufacturer = (id: string) =>
  medicinePatchAction(MANUFACTURERS, id, "restore");

// Medicine Categories

const MEDICINE_CATEGORIES = "/api/medicine-categories";

export const getMedicineCategories = (params?: MasterDataListParams) =>
  medicineList<MasterDataRecord>(MEDICINE_CATEGORIES, params);

export const getDeletedMedicineCategories = (
  params?: MasterDataListParams,
) => medicineDeletedList<MasterDataRecord>(MEDICINE_CATEGORIES, params);

export const createMedicineCategory = (data: MedicineMasterInput) =>
  medicineCreate<MasterDataRecord>(MEDICINE_CATEGORIES, data);

export const updateMedicineCategory = (
  id: string,
  data: MedicineMasterInput,
) => medicineUpdate<MasterDataRecord>(MEDICINE_CATEGORIES, id, data);

export const activateMedicineCategory = (id: string) =>
  medicinePatchAction(MEDICINE_CATEGORIES, id, "activate");

export const deactivateMedicineCategory = (id: string) =>
  medicinePatchAction(MEDICINE_CATEGORIES, id, "deactivate");

export const deleteMedicineCategory = (id: string) =>
  medicineDelete(MEDICINE_CATEGORIES, id);

export const restoreMedicineCategory = (id: string) =>
  medicinePatchAction(MEDICINE_CATEGORIES, id, "restore");
