
"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import CategoryAttributeManager from "@/components/forms/category-attribute-manager";
import {
  Archive,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  Database,
  Edit3,
  Factory,
  Layers3,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Tag,
  X,
  FlaskConical,
  Ruler,
} from "lucide-react";

import {
  activateBrand,
  activateDepartment,
  activateDosageForm,
  activateGenericName,
  activateManufacturer,
  activateMedicineCategory,
  activateMedicineStrength,
  activateProductCategory,
  activateUnit,
  createBrand,
  createDepartment,
  createDosageForm,
  createGenericName,
  createManufacturer,
  createMedicineCategory,
  createMedicineStrength,
  createProductAttribute,
  createProductCategory,
  createUnit,
  deactivateBrand,
  deactivateDepartment,
  deactivateDosageForm,
  deactivateGenericName,
  deactivateManufacturer,
  deactivateMedicineCategory,
  deactivateMedicineStrength,
  deactivateProductCategory,
  deactivateUnit,
  deleteBrand,
  deleteDepartment,
  deleteDosageForm,
  deleteGenericName,
  deleteManufacturer,
  deleteMedicineCategory,
  deleteMedicineStrength,
  deleteProductAttribute,
  deleteProductCategory,
  deleteUnit,
  getArchivedBrands,
  getArchivedDepartments,
  getArchivedProductAttributes,
  getArchivedProductCategories,
  getArchivedUnits,
  getBrands,
  getDeletedDosageForms,
  getDeletedGenericNames,
  getDeletedManufacturers,
  getDeletedMedicineCategories,
  getDeletedMedicineStrengths,
  getDepartments,
  getDosageForms,
  getGenericNames,
  getManufacturers,
  getMedicineCategories,
  getMedicineStrengths,
  getProductAttributes,
  getProductCategories,
  getUnits,
  restoreBrand,
  restoreDepartment,
  restoreDosageForm,
  restoreGenericName,
  restoreManufacturer,
  restoreMedicineCategory,
  restoreMedicineStrength,
  restoreProductAttribute,
  restoreProductCategory,
  restoreUnit,
  updateBrand,
  updateDepartment,
  updateDosageForm,
  updateGenericName,
  updateManufacturer,
  updateMedicineCategory,
  updateMedicineStrength,
  updateProductAttribute,
  updateProductCategory,
  updateUnit,
  type MasterDataRecord,
} from "@/lib/products/master-data-management-api";

// ============================================================
// Types
// ============================================================

type SectionKey =
  | "departments"
  | "categories"
  | "brands"
  | "units"
  | "attributes"
  | "genericNames"
  | "strengths"
  | "dosageForms"
  | "manufacturers"
  | "medicineCategories";

type ViewMode = "active" | "inactive" | "archived";

type FormValues = Record<string, string | boolean>;

interface SectionDefinition {
  key: SectionKey;
  label: string;
  singular: string;
  description: string;
  group: "General" | "Medicine";
  icon: typeof Database;
  supportsInactive: boolean;
  fields: {
    name: string;
    label: string;
    type?: "text" | "textarea" | "select" | "checkbox";
    required?: boolean;
    options?: { value: string; label: string }[];
    placeholder?: string;
    help?: string;
  }[];
}

interface PageResult {
  data: MasterDataRecord[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface SectionApi {
  list: (params: Record<string, unknown>) => Promise<unknown>;
  archived: (params: Record<string, unknown>) => Promise<unknown>;
  create: (payload: never) => Promise<unknown>;
  update: (id: string, payload: never) => Promise<unknown>;
  activate?: (id: string) => Promise<unknown>;
  deactivate?: (id: string) => Promise<unknown>;
  archive: (id: string) => Promise<unknown>;
  restore: (id: string) => Promise<unknown>;
}

// ============================================================
// Section definitions
// ============================================================

const sections: SectionDefinition[] = [
  {
    key: "departments",
    label: "Departments",
    singular: "Department",
    description: "Organize your store into major departments.",
    group: "General",
    icon: Building2,
    supportsInactive: true,
    fields: [
      {
        name: "code",
        label: "Department Code",
        required: true,
        placeholder: "e.g. GROCERY",
      },
      {
        name: "name",
        label: "Department Name",
        required: true,
        placeholder: "e.g. Grocery",
      },
      { name: "description", label: "Description", type: "textarea" },
    ],
  },
  {
    key: "categories",
    label: "Product Categories",
    singular: "Product Category",
    description: "Create a structured hierarchy for your products.",
    group: "General",
    icon: Layers3,
    supportsInactive: true,
    fields: [
      {
        name: "department_id",
        label: "Department",
        type: "select",
        required: true,
      },
      {
        name: "parent_id",
        label: "Parent Category",
        type: "select",
        help: "Leave empty to create a top-level category.",
      },
      {
        name: "code",
        label: "Category Code",
        placeholder: "Optional category code",
      },
      { name: "name", label: "Category Name", required: true },
      { name: "product_type", label: "Product Type", type: "select", required: true, options: [
        {value:"GENERAL", label:"General products"},
        {value:"MEDICINE", label:"Medicine"},
        {value:"BOTH", label:"Medicine and general"},
      ] },
      { name: "description", label: "Description", type: "textarea" },
    ],
  },
  {
    key: "brands",
    label: "Brands",
    singular: "Brand",
    description: "Manage product brands and manufacturers' brands.",
    group: "General",
    icon: Tag,
    supportsInactive: true,
    fields: [
      {
        name: "name",
        label: "Brand Name",
        required: true,
        placeholder: "e.g. Samsung",
      },
      { name: "product_type", label: "Product Type", type: "select", required: true, options: [
        {value:"BOTH", label:"Medicine and general"},
        {value:"MEDICINE", label:"Medicine"},
        {value:"GENERAL", label:"General products"},
      ] },
      { name: "description", label: "Description", type: "textarea" },
    ],
  },
  {
    key: "units",
    label: "Units",
    singular: "Unit",
    description: "Define measurement and selling units used by products.",
    group: "General",
    icon: Ruler,
    supportsInactive: true,
    fields: [
      {
        name: "code",
        label: "Unit Code",
        required: true,
        placeholder: "e.g. PCS",
      },
      {
        name: "name",
        label: "Unit Name",
        required: true,
        placeholder: "e.g. Piece",
      },
      { name: "symbol", label: "Symbol", placeholder: "e.g. pc" },
      {
        name: "allows_fraction",
        label: "Allow Fractional Quantity",
        type: "checkbox",
        help: "Enable for units that can be sold in fractions.",
      },
    ],
  },
  {
    key: "attributes",
    label: "Product Attributes",
    singular: "Product Attribute",
    description: "Define additional characteristics for product variants.",
    group: "General",
    icon: Settings2,
    supportsInactive: false,
    fields: [
      {
        name: "scope",
        label: "Attribute Scope",
        type: "select",
        required: true,
        options: [
          { value: "global", label: "Global Attribute" },
          { value: "category", label: "Category-specific Attribute" },
        ],
      },
      { name: "category_id", label: "Category", type: "select" },
      {
        name: "name",
        label: "Attribute Name",
        required: true,
        placeholder: "e.g. Colour, Size, Volume",
      },
      {
        name: "data_type",
        label: "Data Type",
        type: "select",
        required: true,
        options: [
          { value: "TEXT", label: "Text" },
          { value: "NUMBER", label: "Number" },
          { value: "BOOLEAN", label: "Boolean" },
          { value: "DATE", label: "Date" },
        ],
      },
      {
        name: "unit_label",
        label: "Unit Label",
        placeholder: "e.g. ml, kg, cm",
      },
      { name: "is_required", label: "Required Attribute", type: "checkbox" },
    ],
  },
  {
    key: "genericNames",
    label: "Generic Names",
    singular: "Generic Name",
    description: "Maintain the generic medicine reference list.",
    group: "Medicine",
    icon: FlaskConical,
    supportsInactive: false,
    fields: [{ name: "name", label: "Generic Name", required: true }],
  },
  {
    key: "strengths",
    label: "Medicine Strengths",
    singular: "Medicine Strength",
    description: "Manage medicine strengths such as 500 mg and 250 mg.",
    group: "Medicine",
    icon: ClipboardList,
    supportsInactive: false,
    fields: [{ name: "name", label: "Strength", required: true }],
  },
  {
    key: "dosageForms",
    label: "Dosage Forms",
    singular: "Dosage Form",
    description: "Manage tablets, capsules, syrups, injections and other forms.",
    group: "Medicine",
    icon: Package,
    supportsInactive: false,
    fields: [{ name: "name", label: "Dosage Form", required: true }],
  },
  {
    key: "manufacturers",
    label: "Manufacturers",
    singular: "Manufacturer",
    description: "Maintain the medicine manufacturer reference list.",
    group: "Medicine",
    icon: Factory,
    supportsInactive: false,
    fields: [{ name: "name", label: "Manufacturer Name", required: true }],
  },
  {
    key: "medicineCategories",
    label: "Medicine Categories",
    singular: "Medicine Category",
    description: "Classify medicines using your pharmacy categories.",
    group: "Medicine",
    icon: Layers3,
    supportsInactive: false,
    fields: [{ name: "name", label: "Medicine Category", required: true }],
  },
];

// ============================================================
// API adapters
// ============================================================

const api = {
  departments: {
    list: getDepartments,
    archived: getArchivedDepartments,
    create: createDepartment,
    update: updateDepartment,
    activate: activateDepartment,
    deactivate: deactivateDepartment,
    archive: deleteDepartment,
    restore: restoreDepartment,
  },
  categories: {
    list: getProductCategories,
    archived: getArchivedProductCategories,
    create: createProductCategory,
    update: updateProductCategory,
    activate: activateProductCategory,
    deactivate: deactivateProductCategory,
    archive: deleteProductCategory,
    restore: restoreProductCategory,
  },
  brands: {
    list: getBrands,
    archived: getArchivedBrands,
    create: createBrand,
    update: updateBrand,
    activate: activateBrand,
    deactivate: deactivateBrand,
    archive: deleteBrand,
    restore: restoreBrand,
  },
  units: {
    list: getUnits,
    archived: getArchivedUnits,
    create: createUnit,
    update: updateUnit,
    activate: activateUnit,
    deactivate: deactivateUnit,
    archive: deleteUnit,
    restore: restoreUnit,
  },
  attributes: {
    list: getProductAttributes,
    archived: getArchivedProductAttributes,
    create: createProductAttribute,
    update: updateProductAttribute,
    archive: deleteProductAttribute,
    restore: restoreProductAttribute,
  },
  genericNames: {
    list: getGenericNames,
    archived: getDeletedGenericNames,
    create: createGenericName,
    update: updateGenericName,
    activate: activateGenericName,
    deactivate: deactivateGenericName,
    archive: deleteGenericName,
    restore: restoreGenericName,
  },
  strengths: {
    list: getMedicineStrengths,
    archived: getDeletedMedicineStrengths,
    create: createMedicineStrength,
    update: updateMedicineStrength,
    activate: activateMedicineStrength,
    deactivate: deactivateMedicineStrength,
    archive: deleteMedicineStrength,
    restore: restoreMedicineStrength,
  },
  dosageForms: {
    list: getDosageForms,
    archived: getDeletedDosageForms,
    create: createDosageForm,
    update: updateDosageForm,
    activate: activateDosageForm,
    deactivate: deactivateDosageForm,
    archive: deleteDosageForm,
    restore: restoreDosageForm,
  },
  manufacturers: {
    list: getManufacturers,
    archived: getDeletedManufacturers,
    create: createManufacturer,
    update: updateManufacturer,
    activate: activateManufacturer,
    deactivate: deactivateManufacturer,
    archive: deleteManufacturer,
    restore: restoreManufacturer,
  },
  medicineCategories: {
    list: getMedicineCategories,
    archived: getDeletedMedicineCategories,
    create: createMedicineCategory,
    update: updateMedicineCategory,
    activate: activateMedicineCategory,
    deactivate: deactivateMedicineCategory,
    archive: deleteMedicineCategory,
    restore: restoreMedicineCategory,
  },
} as const;

// ============================================================
// Helpers
// ============================================================

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

function getInitialFormValues(section: SectionDefinition): FormValues {
  const values: FormValues = {};

  for (const field of section.fields) {
    if (field.type === "checkbox") {
      values[field.name] = false;
    } else if (field.name === "data_type") {
      values[field.name] = "TEXT";
    } else if (field.name === "scope") {
      values[field.name] = "global";
    } else if (field.name === "product_type") {
      values[field.name] = "BOTH";
    } else {
      values[field.name] = "";
    }
  }

  return values;
}

function getFormValuesFromRecord(
  section: SectionDefinition,
  record: MasterDataRecord,
): FormValues {
  const values = getInitialFormValues(section);
  const source = record as unknown as Record<string, unknown>;

  for (const field of section.fields) {
    const value = source[field.name];

    if (value !== undefined && value !== null) {
      values[field.name] =
        typeof value === "boolean" ? value : String(value);
    }
  }

  if (section.key === "attributes") {
    values.scope = source.category_id ? "category" : "global";
    values.category_id = source.category_id
      ? String(source.category_id)
      : "";
  }

  return values;
}

function getRecordStatus(record: MasterDataRecord, view: ViewMode) {
  if (view === "archived" || Boolean(record.deleted_at)) {
    return {
      label: "Archived",
      className: "bg-slate-100 text-slate-600 ring-slate-200",
    };
  }

  if (record.is_active === undefined) {
    return {
      label: "Available",
      className: "bg-sky-50 text-sky-700 ring-sky-200",
    };
  }

  if (record.is_active) {
    return {
      label: "Active",
      className: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    };
  }

  return {
    label: "Inactive",
    className: "bg-amber-50 text-amber-700 ring-amber-200",
  };
}

// Safely read the total count returned by a paginated API.
function extractTotal(response: unknown): number {
  if (!response || typeof response !== "object") return 0;

  const result = response as Partial<PageResult>;

  if (typeof result.pagination?.total === "number") {
    return result.pagination.total;
  }

  return Array.isArray(result.data) ? result.data.length : 0;
}

// ============================================================
// Main page
// ============================================================

export default function MasterDataPage() {
  const [selectedKey, setSelectedKey] =
    useState<SectionKey>("departments");

  const [view, setView] = useState<ViewMode>("active");

  const [records, setRecords] = useState<MasterDataRecord[]>([]);
  const [departments, setDepartments] = useState<MasterDataRecord[]>([]);
  const [categories, setCategories] = useState<MasterDataRecord[]>([]);

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const limit = 20;

  // Pagination count for the currently selected view.
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Overall counts, independent of the selected view and search.
  const [allRecordsTotal, setAllRecordsTotal] = useState(0);
  const [activeTotal, setActiveTotal] = useState(0);
  const [inactiveTotal, setInactiveTotal] = useState(0);
  const [archivedTotal, setArchivedTotal] = useState(0);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRecord, setEditingRecord] =
    useState<MasterDataRecord | null>(null);

  const [formValues, setFormValues] = useState<FormValues>({});
  const [categoryAttributes, setCategoryAttributes] = useState<Array<{name:string;data_type:"TEXT"|"NUMBER"|"BOOLEAN"|"DATE";unit_label:string|null;is_required:boolean}>>([]);

  const currentSection = useMemo(
    () => sections.find((section) => section.key === selectedKey)!,
    [selectedKey],
  );

  const currentApi = api[selectedKey] as unknown as SectionApi;

  const generalSections = sections.filter(
    (item) => item.group === "General",
  );

  const medicineSections = sections.filter(
    (item) => item.group === "Medicine",
  );

  // ----------------------------------------------------------
  // Supporting dropdown data
  // ----------------------------------------------------------

  const loadSupportingData = useCallback(async () => {
    try {
      const [departmentResponse, categoryResponse] = await Promise.all([
        getDepartments({
          page: 1,
          limit: 100,
          status: "active",
        }),
        getProductCategories({
          page: 1,
          limit: 100,
          status: "active",
          level: "all",
        }),
      ]);

      setDepartments(departmentResponse.data ?? []);
      setCategories(categoryResponse.data ?? []);
    } catch (err) {
      console.error("Failed to load supporting master data:", err);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      await Promise.resolve();

      if (!cancelled) {
        await loadSupportingData();
      }
    }

    void run();

    return () => {
      cancelled = true;
    };
  }, [loadSupportingData]);

  // ----------------------------------------------------------
  // Load records and independent counts
  // ----------------------------------------------------------

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      // 1. Load records for the selected tab.
      const currentResponse = (
        view === "archived"
          ? await currentApi.archived({
              search,
              page,
              limit,
            })
          : await currentApi.list({
              search,
              page,
              limit,
              status: currentSection.supportsInactive ? view : "active",
            })
      ) as PageResult;

      setRecords(currentResponse.data ?? []);

      // This total is only for pagination of the current view.
      setTotal(
        currentResponse.pagination?.total ??
          currentResponse.data?.length ??
          0,
      );

      setTotalPages(
        Math.max(currentResponse.pagination?.totalPages ?? 1, 1),
      );

      // 2. Independently retrieve counts for all three statuses.
      // Search is intentionally excluded from these requests.
      const countResults = await Promise.allSettled([
        currentApi.list({
          page: 1,
          limit: 1,
          status: "active",
        }),

        currentSection.supportsInactive
          ? currentApi.list({
              page: 1,
              limit: 1,
              status: "inactive",
            })
          : Promise.resolve({
              data: [],
              pagination: { total: 0 },
            }),

        currentApi.archived({
          page: 1,
          limit: 1,
        }),
      ]);

      const activeCount =
        countResults[0].status === "fulfilled"
          ? extractTotal(countResults[0].value)
          : 0;

      const inactiveCount =
        countResults[1].status === "fulfilled"
          ? extractTotal(countResults[1].value)
          : 0;

      const archivedCount =
        countResults[2].status === "fulfilled"
          ? extractTotal(countResults[2].value)
          : 0;

      setActiveTotal(activeCount);
      setInactiveTotal(inactiveCount);
      setArchivedTotal(archivedCount);

      // Total is the sum of all statuses, not the current page.
      setAllRecordsTotal(
        activeCount + inactiveCount + archivedCount,
      );
    } catch (err) {
      setRecords([]);
      setTotal(0);
      setTotalPages(1);
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [
    currentApi,
    currentSection.supportsInactive,
    limit,
    page,
    search,
    view,
  ]);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      await Promise.resolve();

      if (!cancelled) {
        await loadRecords();
      }
    }

    void run();

    return () => {
      cancelled = true;
    };
  }, [loadRecords]);

  // ----------------------------------------------------------
  // Navigation and filters
  // ----------------------------------------------------------

  function changeSection(key: SectionKey) {
    setSelectedKey(key);
    setView("active");
    setPage(1);
    setSearch("");
    setError("");
    setSuccess("");
  }

  function changeView(nextView: ViewMode) {
    setView(nextView);
    setPage(1);
    setError("");
  }

  // ----------------------------------------------------------
  // Dialog
  // ----------------------------------------------------------

  function openCreateDialog() {
    setEditingRecord(null);
    setCategoryAttributes([]);
    setFormValues(getInitialFormValues(currentSection));
    setError("");
    setDialogOpen(true);
  }

  function openEditDialog(record: MasterDataRecord) {
    setEditingRecord(record);
    setFormValues(getFormValuesFromRecord(currentSection, record));
    setError("");
    setDialogOpen(true);
  }

  function closeDialog() {
    if (saving) return;

    setDialogOpen(false);
    setEditingRecord(null);
    setError("");
  }

  function updateFormValue(name: string, value: string | boolean) {
    setFormValues((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  // ----------------------------------------------------------
  // Payload preparation
  // ----------------------------------------------------------

  function preparePayload(): Record<string, unknown> {
    const payload: Record<string, unknown> = {};

    for (const field of currentSection.fields) {
      if (field.name === "scope") continue;

      const value = formValues[field.name];

      if (field.type === "checkbox") {
        payload[field.name] = Boolean(value);
      } else if (typeof value === "string") {
        const trimmed = value.trim();
        payload[field.name] = trimmed === "" ? null : trimmed;
      }
    }

    if (selectedKey === "attributes") {
      payload.category_id =
        formValues.scope === "category"
          ? formValues.category_id || null
          : null;
    }

    return payload;
  }

  // ----------------------------------------------------------
  // Save
  // ----------------------------------------------------------

  async function handleSave(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    for (const field of currentSection.fields) {
      if (!field.required) continue;

      if (
        field.type !== "checkbox" &&
        !String(formValues[field.name] ?? "").trim()
      ) {
        setError(`${field.label} is required.`);
        return;
      }
    }

    if (
      selectedKey === "attributes" &&
      formValues.scope === "category" &&
      !formValues.category_id
    ) {
      setError("Please select a category for this attribute.");
      return;
    }

    setSaving(true);

    try {
      const payload = preparePayload();
      if (selectedKey === "categories" && !editingRecord) payload.attributes = categoryAttributes;

      if (editingRecord) {
        await currentApi.update(editingRecord.id, payload as never);
        setSuccess(`${currentSection.singular} updated successfully.`);
      } else {
        await currentApi.create(payload as never);
        setSuccess(`${currentSection.singular} created successfully.`);
      }

      setDialogOpen(false);
      setEditingRecord(null);

      await Promise.all([
        loadRecords(),
        loadSupportingData(),
      ]);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // ----------------------------------------------------------
  // Record actions
  // ----------------------------------------------------------

  async function runAction(
    action: "activate" | "deactivate" | "archive" | "restore",
    record: MasterDataRecord,
  ) {
    const messages = {
      activate: `Activate "${record.name}"?`,
      deactivate: `Deactivate "${record.name}"?`,
      archive: `Archive "${record.name}"? It will be removed from active lists.`,
      restore: `Restore "${record.name}"?`,
    };

    if (!window.confirm(messages[action])) return;

    setError("");
    setSuccess("");

    try {
      const actionFunction = currentApi[action];

      if (!actionFunction) {
        throw new Error(
          "This action is not available for this record.",
        );
      }

      await actionFunction(record.id);

      const actionMessages = {
        activate: `${record.name} activated successfully.`,
        deactivate: `${record.name} deactivated successfully.`,
        archive: `${record.name} archived successfully.`,
        restore: `${record.name} restored successfully.`,
      };

      setSuccess(actionMessages[action]);

      if (action === "restore") {
        setView("active");
        setPage(1);
      } else {
        await loadRecords();
      }

      await loadSupportingData();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  // ----------------------------------------------------------
  // Display helpers
  // ----------------------------------------------------------

  const ActiveIcon = currentSection.icon;

  // ----------------------------------------------------------
  // Render
  // ----------------------------------------------------------

  return (
    <div className="min-h-full w-full min-w-0 max-w-full space-y-6 pb-8">
      {/* Page heading */}
      <div className="relative overflow-hidden rounded-2xl bg-linear-to-br from-slate-950 via-slate-900 to-emerald-950 px-4 py-6 text-white shadow-sm sm:px-8 sm:py-7">
        <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-2 -top-10 h-44 w-44 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute bottom-0 right-32 h-32 w-32 rounded-full bg-emerald-400/10 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-emerald-100">
              <Database size={13} />
              SYSTEM CONFIGURATION
            </div>

            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Master Data Center
            </h1>

            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
              Manage the reference data that powers your products,
              inventory and pharmacy operations.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateDialog}
            className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-950/30 transition hover:bg-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-300 focus:ring-offset-2 focus:ring-offset-slate-900 sm:w-auto"
          >
            <Plus size={18} />
            Add {currentSection.singular}
          </button>
        </div>
      </div>

      {/* Notifications */}
      {error && !dialogOpen && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <div className="flex min-w-0 items-start gap-2">
            <CircleAlert size={18} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>

          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Dismiss error"
            className="shrink-0"
          >
            <X size={17} />
          </button>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <div className="flex min-w-0 items-start gap-2">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
            <span>{success}</span>
          </div>

          <button
            type="button"
            onClick={() => setSuccess("")}
            aria-label="Dismiss success message"
            className="shrink-0"
          >
            <X size={17} />
          </button>
        </div>
      )}

      {/* Main workspace */}
      <div className="w-full min-w-0 space-y-6">
        {/* Configuration cards */}
        <aside className="min-w-0">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Configuration Menu
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Select a section to manage its reference data.
            </p>
          </div>

          <div className="space-y-6">
            {/* General Configuration */}
            <div>
              <div className="mb-3 flex items-center gap-2">
                <Building2 size={16} className="text-emerald-600" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  General Configuration
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
                {generalSections.map((section) => {
                  const Icon = section.icon;
                  const selected = selectedKey === section.key;

                  return (
                    <button
                      key={section.key}
                      type="button"
                      onClick={() => changeSection(section.key)}
                      aria-pressed={selected}
                      className={`group relative flex min-h-36 min-w-0 flex-col items-start rounded-2xl border p-4 text-left transition-all duration-200 ${
                        selected
                          ? "border-emerald-300 bg-emerald-50 shadow-sm ring-2 ring-emerald-100"
                          : "border-slate-200 bg-white hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md"
                      }`}
                    >
                      <div
                        className={`mb-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                          selected
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-600 group-hover:bg-emerald-100 group-hover:text-emerald-700"
                        }`}
                      >
                        <Icon size={21} />
                      </div>

                      <span className="wrap-break-word text-sm font-semibold text-slate-900">
                        {section.label}
                      </span>

                      <span className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">
                        {section.description}
                      </span>

                      <div className="mt-auto flex w-full items-center justify-between gap-2 pt-3">
                        <span
                          className={`text-[10px] font-semibold ${
                            selected
                              ? "text-emerald-700"
                              : "text-slate-400"
                          }`}
                        >
                          {selected ? "Currently selected" : "Manage"}
                        </span>

                        <ChevronRight
                          size={15}
                          className={`shrink-0 transition-transform ${
                            selected
                              ? "translate-x-0.5 text-emerald-600"
                              : "text-slate-400 group-hover:translate-x-1 group-hover:text-emerald-600"
                          }`}
                        />
                      </div>

                      {selected && (
                        <span className="absolute right-3 top-3 h-2 w-2 rounded-full bg-emerald-500" />
                      )}
                    </button>
                  );
                })}

              </div>
            </div>

            {/* Medicine Reference Data */}
            <div>
              <div className="mb-3 flex items-center gap-2">
                <FlaskConical size={16} className="text-violet-600" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Medicine Reference Data
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
                {medicineSections.map((section) => {
                  const Icon = section.icon;
                  const selected = selectedKey === section.key;

                  return (
                    <button
                      key={section.key}
                      type="button"
                      onClick={() => changeSection(section.key)}
                      aria-pressed={selected}
                      className={`group relative flex min-h-36 min-w-0 flex-col items-start rounded-2xl border p-4 text-left transition-all duration-200 ${
                        selected
                          ? "border-violet-300 bg-violet-50 shadow-sm ring-2 ring-violet-100"
                          : "border-slate-200 bg-white hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-md"
                      }`}
                    >
                      <div
                        className={`mb-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                          selected
                            ? "bg-violet-600 text-white"
                            : "bg-slate-100 text-slate-600 group-hover:bg-violet-100 group-hover:text-violet-700"
                        }`}
                      >
                        <Icon size={21} />
                      </div>

                      <span className="wrap-break-word text-sm font-semibold text-slate-900">
                        {section.label}
                      </span>

                      <span className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">
                        {section.description}
                      </span>

                      <div className="mt-auto flex w-full items-center justify-between gap-2 pt-3">
                        <span
                          className={`text-[10px] font-semibold ${
                            selected
                              ? "text-violet-700"
                              : "text-slate-400"
                          }`}
                        >
                          {selected ? "Currently selected" : "Manage"}
                        </span>

                        <ChevronRight
                          size={15}
                          className={`shrink-0 transition-transform ${
                            selected
                              ? "translate-x-0.5 text-violet-600"
                              : "text-slate-400 group-hover:translate-x-1 group-hover:text-violet-600"
                          }`}
                        />
                      </div>

                      {selected && (
                        <span className="absolute right-3 top-3 h-2 w-2 rounded-full bg-violet-500" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>

        {/* Main records panel */}
        <section className="w-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Section header and record counts */}
          <div className="border-b border-slate-100 px-4 py-5 sm:px-6">
            <div className="flex flex-col justify-between gap-4 2xl:flex-row 2xl:items-center">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <ActiveIcon size={22} />
                </div>

                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-slate-900">
                    {currentSection.label}
                  </h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {currentSection.description}
                  </p>
                </div>
              </div>

              {/* Independent record count cards */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:flex 2xl:flex-wrap 2xl:items-center">
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Total Records
                  </p>
                  <p className="text-lg font-semibold tabular-nums text-slate-900">
                    {allRecordsTotal}
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600">
                    Active
                  </p>
                  <p className="text-lg font-semibold tabular-nums text-emerald-800">
                    {activeTotal}
                  </p>
                </div>

                {currentSection.supportsInactive && (
                  <div className="rounded-xl border border-amber-100 bg-amber-50/50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-600">
                      Inactive
                    </p>
                    <p className="text-lg font-semibold tabular-nums text-amber-800">
                      {inactiveTotal}
                    </p>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Archived
                  </p>
                  <p className="text-lg font-semibold tabular-nums text-slate-700">
                    {archivedTotal}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Toolbar */}
          <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full min-w-0 lg:max-w-md xl:max-w-lg">
              <Search
                size={17}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder={`Search ${currentSection.label.toLowerCase()}...`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white focus:ring-4 focus:ring-emerald-50"
              />
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              <button
                type="button"
                onClick={openCreateDialog}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 sm:flex-none"
              >
                <Plus size={17} />
                Add New
              </button>

              <button
                type="button"
                onClick={() => void loadRecords()}
                disabled={loading}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-50"
              >
                <RefreshCw
                  size={15}
                  className={loading ? "animate-spin" : ""}
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </div>

          {/* Record status filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => changeView("active")}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  view === "active"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Active ({activeTotal})
              </button>

              {currentSection.supportsInactive && (
                <button
                  type="button"
                  onClick={() => changeView("inactive")}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
                    view === "inactive"
                      ? "bg-amber-500 text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Inactive ({inactiveTotal})
                </button>
              )}

              <button
                type="button"
                onClick={() => changeView("archived")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  view === "archived"
                    ? "bg-slate-700 text-white shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Archive size={13} />
                Archived ({archivedTotal})
              </button>
            </div>

            <span className="text-xs text-slate-400">
              Viewing:{" "}
              <span className="font-semibold capitalize text-slate-600">
                {view}
              </span>
            </span>
          </div>

          {/* Records table */}
          <div className="w-full min-w-0 overflow-x-auto">
            <table className="w-full min-w-190 text-left text-sm">
              <thead>
                <tr className="bg-slate-50/80 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                  <th className="px-6 py-3.5">Record</th>
                  <th className="px-5 py-3.5">Details</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-16 text-center">
                      <div className="inline-flex items-center gap-2 text-sm text-slate-500">
                        <RefreshCw size={17} className="animate-spin" />
                        Loading records...
                      </div>
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-16 text-center">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                        <Database size={24} />
                      </div>

                      <p className="mt-4 font-semibold text-slate-800">
                        No records found
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        {search
                          ? "Try another search term."
                          : "There are no records in this view yet."}
                      </p>

                      {!search && view !== "archived" && (
                        <button
                          type="button"
                          onClick={openCreateDialog}
                          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                        >
                          <Plus size={14} />
                          Add first record
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  records.map((record) => {
                    const status = getRecordStatus(record, view);

                    return (
                      <tr
                        key={record.id}
                        className="group transition hover:bg-slate-50/80"
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 transition group-hover:bg-emerald-50 group-hover:text-emerald-700">
                              <ActiveIcon size={16} />
                            </div>

                            <div className="min-w-0">
                              <p className="font-semibold text-slate-800">
                                {record.name}
                              </p>

                              {"code" in record && Boolean(record.code) && (
                                <p className="mt-0.5 text-xs text-slate-400">
                                  Code: {String(record.code)}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="max-w-xs px-5 py-4 text-xs leading-5 text-slate-500">
                          {"description" in record && record.description
                            ? String(record.description)
                            : "—"}
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${status.className}`}
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            {status.label}
                          </span>
                        </td>

                        <td className="px-6 py-4">
                          <div className="flex items-center justify-end gap-1">
                            {view !== "archived" && (
                              <button
                                type="button"
                                title="Edit record"
                                aria-label={`Edit ${record.name}`}
                                onClick={() => openEditDialog(record)}
                                className="rounded-lg p-2 text-slate-400 transition hover:bg-blue-50 hover:text-blue-700"
                              >
                                <Edit3 size={16} />
                              </button>
                            )}

                            {view === "archived" ? (
                              <button
                                type="button"
                                title="Restore record"
                                aria-label={`Restore ${record.name}`}
                                onClick={() =>
                                  void runAction("restore", record)
                                }
                                className="rounded-lg p-2 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-700"
                              >
                                <RotateCcw size={16} />
                              </button>
                            ) : (
                              <>
                                {currentSection.supportsInactive &&
                                  record.is_active !== undefined &&
                                  (record.is_active ? (
                                    <button
                                      type="button"
                                      title="Deactivate record"
                                      aria-label={`Deactivate ${record.name}`}
                                      onClick={() =>
                                        void runAction("deactivate", record)
                                      }
                                      className="rounded-lg p-2 text-slate-400 transition hover:bg-amber-50 hover:text-amber-700"
                                    >
                                      <X size={17} />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      title="Activate record"
                                      aria-label={`Activate ${record.name}`}
                                      onClick={() =>
                                        void runAction("activate", record)
                                      }
                                      className="rounded-lg p-2 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-700"
                                    >
                                      <Check size={17} />
                                    </button>
                                  ))}

                                <button
                                  type="button"
                                  title="Archive record"
                                  aria-label={`Archive ${record.name}`}
                                  onClick={() =>
                                    void runAction("archive", record)
                                  }
                                  className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-700"
                                >
                                  <Archive size={16} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-slate-500">
              Showing{" "}
              <span className="font-semibold text-slate-700">
                {records.length === 0 ? 0 : (page - 1) * limit + 1}
                {"–"}
                {Math.min(page * limit, total)}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-slate-700">
                {total}
              </span>{" "}
              records
            </p>

            <div className="flex items-center justify-end gap-2">
              <button type="button" disabled={page <= 1 || loading} onClick={() => setPage(1)} className="rounded-lg border px-3 py-2 text-xs disabled:opacity-40">First</button>
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() =>
                  setPage((value) => Math.max(1, value - 1))
                }
                className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft size={17} />
              </button>

              <span className="min-w-24 text-center text-xs font-medium text-slate-600">
                Page {page} of {totalPages}
              </span>

              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((value) => value + 1)}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight size={17} />
              </button>
              <button type="button" disabled={page >= totalPages || loading} onClick={() => setPage(totalPages)} className="rounded-lg border px-3 py-2 text-xs disabled:opacity-40">Last</button>
            </div>
          </div>
        </section>
      </div>

      {/* Add / Edit dialog */}
      {dialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/55 p-3 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <div className="my-auto flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/20 bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)]">
            {/* Dialog heading */}
            <div className="relative shrink-0 overflow-hidden bg-linear-to-r from-slate-950 to-emerald-950 px-4 py-5 text-white sm:px-6">
              <div className="pointer-events-none absolute -right-6 -top-12 h-36 w-36 rounded-full border border-white/10" />

              <div className="relative flex items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-emerald-300">
                    {editingRecord ? <Edit3 size={20} /> : <Plus size={21} />}
                  </div>

                  <div className="min-w-0">
                    <h3 className="text-lg font-semibold">
                      {editingRecord ? "Edit" : "Create"}{" "}
                      {currentSection.singular}
                    </h3>

                    <p className="mt-1 text-xs text-slate-300">
                      {editingRecord
                        ? "Update the information for this record."
                        : "Enter the information to create a new record."}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeDialog}
                  disabled={saving}
                  aria-label="Close dialog"
                  className="shrink-0 rounded-lg p-2 text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Dialog form */}
            <form
              onSubmit={handleSave}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                  >
                    <CircleAlert size={17} className="mt-0.5 shrink-0" />
                    {error}
                  </div>
                )}

                {currentSection.fields.map((field) => {
                  if (
                    field.name === "category_id" &&
                    selectedKey === "attributes" &&
                    formValues.scope !== "category"
                  ) {
                    return null;
                  }

                  let options = field.options ?? [];

                  if (field.name === "department_id") {
                    options = departments.map((item) => ({
                      value: item.id,
                      label: item.name,
                    }));
                  }

                  if (field.name === "category_id") {
                    options = categories.map((item) => ({
                      value: item.id,
                      label: item.name,
                    }));
                  }

                  if (field.name === "parent_id") {
                    options = [
                      {
                        value: "",
                        label: "No parent (top-level category)",
                      },
                      ...categories
                        .filter((item) => item.id !== editingRecord?.id)
                        .map((item) => ({
                          value: item.id,
                          label: item.name,
                        })),
                    ];
                  }

                  if (field.type === "checkbox") {
                    return (
                      <label
                        key={field.name}
                        className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4 transition hover:border-emerald-200 hover:bg-emerald-50/30"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(formValues[field.name])}
                          onChange={(event) =>
                            updateFormValue(
                              field.name,
                              event.target.checked,
                            )
                          }
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />

                        <span>
                          <span className="block text-sm font-semibold text-slate-800">
                            {field.label}
                          </span>

                          {field.help && (
                            <span className="mt-1 block text-xs text-slate-500">
                              {field.help}
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  }

                  if (field.type === "select") {
                    return (
                      <div key={field.name}>
                        <label className="mb-2 block text-sm font-semibold text-slate-700">
                          {field.label}
                          {field.required && (
                            <span className="ml-1 text-red-500">*</span>
                          )}
                        </label>

                        <select
                          required={field.required}
                          value={String(formValues[field.name] ?? "")}
                          onChange={(event) =>
                            updateFormValue(field.name, event.target.value)
                          }
                          className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-50"
                        >
                          <option value="">
                            Select {field.label.toLowerCase()}
                          </option>

                          {options.map((option) => (
                            <option
                              key={option.value}
                              value={option.value}
                            >
                              {option.label}
                            </option>
                          ))}
                        </select>

                        {field.help && (
                          <p className="mt-1.5 text-xs text-slate-400">
                            {field.help}
                          </p>
                        )}
                      </div>
                    );
                  }

                  if (field.type === "textarea") {
                    return (
                      <div key={field.name}>
                        <label className="mb-2 block text-sm font-semibold text-slate-700">
                          {field.label}
                        </label>

                        <textarea
                          rows={3}
                          value={String(formValues[field.name] ?? "")}
                          onChange={(event) =>
                            updateFormValue(field.name, event.target.value)
                          }
                          placeholder={field.placeholder}
                          className="w-full min-w-0 resize-y rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-50"
                        />
                      </div>
                    );
                  }

                  return (
                    <div key={field.name}>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">
                        {field.label}
                        {field.required && (
                          <span className="ml-1 text-red-500">*</span>
                        )}
                      </label>

                      <input
                        type="text"
                        required={field.required}
                        value={String(formValues[field.name] ?? "")}
                        onChange={(event) =>
                          updateFormValue(field.name, event.target.value)
                        }
                        placeholder={field.placeholder}
                        className="w-full min-w-0 rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-50"
                      />
                    </div>
                  );
                })}
                {selectedKey === "categories" && !editingRecord && <div className="space-y-3 rounded-xl border p-4 sm:col-span-2">
                  <div className="flex justify-between"><span className="font-semibold">Variant attributes</span><button type="button" className="text-sm text-emerald-700" onClick={()=>setCategoryAttributes(old=>[...old,{name:"",data_type:"TEXT",unit_label:null,is_required:false}])}>+ Add attribute</button></div>
                  <p className="text-xs text-slate-500">These fields appear for products in this category.</p>
                  {categoryAttributes.map((attribute,i)=><div key={i} className="space-y-2 border-t pt-3"><div className="flex gap-2"><input required className="w-full rounded-lg border px-3 py-2 text-sm" placeholder="Attribute name" value={attribute.name} onChange={e=>setCategoryAttributes(old=>old.map((a,n)=>n===i?{...a,name:e.target.value}:a))}/><button type="button" className="text-sm text-red-700" onClick={()=>setCategoryAttributes(old=>old.filter((_,n)=>n!==i))}>Remove</button></div><select className="w-full rounded-lg border px-3 py-2 text-sm" value={attribute.data_type} onChange={e=>setCategoryAttributes(old=>old.map((a,n)=>n===i?{...a,data_type:e.target.value as typeof a.data_type}:a))}><option value="TEXT">Text</option><option value="NUMBER">Number</option><option value="BOOLEAN">Yes / No</option><option value="DATE">Date</option></select><input className="w-full rounded-lg border px-3 py-2 text-sm" placeholder="Unit label (optional)" value={attribute.unit_label??""} onChange={e=>setCategoryAttributes(old=>old.map((a,n)=>n===i?{...a,unit_label:e.target.value||null}:a))}/><label className="flex gap-2 text-sm"><input type="checkbox" checked={attribute.is_required} onChange={e=>setCategoryAttributes(old=>old.map((a,n)=>n===i?{...a,is_required:e.target.checked}:a))}/>Required</label></div>)}
                </div>}
                {selectedKey === "categories" && editingRecord && <CategoryAttributeManager key={editingRecord.id} categoryId={editingRecord.id} onChanged={() => { void loadSupportingData(); }}/>}
              </div>
              {/* Dialog footer */}
              <div className="flex shrink-0 flex-col-reverse gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-4 sm:flex-row sm:justify-end sm:px-6">
                <button
                  type="button"
                  onClick={closeDialog}
                  disabled={saving}
                  className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <RefreshCw size={16} className="animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      {editingRecord ? (
                        <Check size={16} />
                      ) : (
                        <Plus size={16} />
                      )}
                      {editingRecord ? "Save Changes" : "Create Record"}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
