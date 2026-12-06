
"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { X, Plus, Trash2, Package } from "lucide-react";

import { createProduct } from "@/lib/products/api";
import { apiRequest } from "@/lib/api/client";
import {
  getProductFormMasterData,
  getProductAttributes,
  searchBrands,
  type BrandOption,
  type ProductFormMasterData,
} from "@/lib/products/master-data";

import {
  createDepartment,
  createProductCategory,
  createBrand,
  createGenericName,
  createMedicineStrength,
  createDosageForm,
  createManufacturer,
  createMedicineCategory,
  createUnit,
} from "@/lib/products/master-data-management-api";

import MasterDataQuickAddDialog, {
  type QuickAddType,
  type QuickAddValues,
} from "@/components/forms/master-data-quick-add-dialog";

import SearchableSelect from "@/components/forms/searchable-select";
import CategoryAttributeManager from "@/components/forms/category-attribute-manager";
import { ProductCombinedEditor, type CombinedEditorHandle } from "@/components/forms/product-combined-editor";

import type {
  Product,
  ProductCreateInput,
  ProductTrackingPolicy,
} from "@/lib/products/types";

interface ProductFormDialogProps {
  open: boolean;
  product?: Product | null;
  onClose: () => void;
  onCreated: () => void;
  onVariantChanged?: () => void;
}

interface BarcodeRow {
  barcode_value: string;
  barcode_type: "MANUFACTURER";
  is_primary: boolean;
}

const EMPTY_MASTER_DATA: ProductFormMasterData = {
  departments: [],
  categories: [],
  brands: [],
  units: [],
  attributes: [],
  genericNames: [],
  strengths: [],
  dosageForms: [],
  manufacturers: [],
  medicineCategories: [],
};

export default function ProductFormDialog(props: ProductFormDialogProps) {
  const dialogKey = `${props.open ? "open" : "closed"}:${props.product?.id ?? "create"}`;

  return <ProductFormDialogContent key={dialogKey} {...props} />;
}

function ProductFormDialogContent({
  open,
  product = null,
  onClose,
  onCreated,
}: ProductFormDialogProps) {
  const isEditing = Boolean(product);
  const combinedEditorRef = useRef<CombinedEditorHandle>(null);

  const [masterData, setMasterData] =
    useState<ProductFormMasterData>(EMPTY_MASTER_DATA);

  const [loadingMasterData, setLoadingMasterData] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [quickAddType, setQuickAddType] = useState<QuickAddType | null>(null);

  /* Product fields */

  const [productType, setProductType] = useState<"GENERAL" | "MEDICINE">(
    product?.product_type === "MEDICINE" ? "MEDICINE" : "GENERAL",
  );
  
  const [productName, setProductName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  
  const [departmentId, setDepartmentId] = useState("");
  const [categoryId, setCategoryId] = useState(product?.category_id ?? "");
  const [brandId, setBrandId] = useState(product?.brand_id ?? "");
  const [brandSearch, setBrandSearch] = useState("");
  const [brandResults, setBrandResults] = useState<BrandOption[]>([]);

  /* Medicine fields */

  const [genericNameId, setGenericNameId] = useState("");
  const [strengthId, setStrengthId] = useState("");
  const [dosageFormId, setDosageFormId] = useState("");
  const [manufacturerId, setManufacturerId] = useState("");
  const [medicineCategoryId, setMedicineCategoryId] = useState("");

  /* Variant fields */

  const [trackingPolicy, setTrackingPolicy] =
    useState<ProductTrackingPolicy>("QUANTITY");

  const [baseUnitId, setBaseUnitId] = useState("");
  const [extraUnitId, setExtraUnitId] = useState("");
  const [extraConversionFactor, setExtraConversionFactor] = useState("1");

  const [extraUnitPurchase, setExtraUnitPurchase] = useState(true);
  const [extraUnitSale, setExtraUnitSale] = useState(true);
  const [moreUnits, setMoreUnits] = useState<Array<{unitId:string; factor:string; purchase:boolean; sale:boolean}>>([]);

  /* Attributes */

  const [attributeValues, setAttributeValues] = useState<
    Record<string, string>
  >({});

  const [variantNameAttributeIds, setVariantNameAttributeIds] = useState<
    string[]
  >([]);

  /* Manufacturer barcodes */

  const [barcodes, setBarcodes] = useState<BarcodeRow[]>([
    {
      barcode_value: "",
      barcode_type: "MANUFACTURER",
      is_primary: true,
    },
  ]);

  /* Generate medicine product name during creation */

  const generatedMedicineProductName = useMemo(() => {
    if (productType !== "MEDICINE") return "";

    const selectedBrand = masterData.brands.find(
      (item) => item.id === brandId,
    );

    const selectedStrength = masterData.strengths.find(
      (item) => item.id === strengthId,
    );

    const selectedDosageForm = masterData.dosageForms.find(
      (item) => item.id === dosageFormId,
    );

    if (!selectedBrand || !selectedStrength || !selectedDosageForm) {
      return "";
    }

    return [
      selectedBrand.name,
      selectedStrength.name,
      selectedDosageForm.name,
    ]
      .map((value) => value.trim())
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ");
  }, [
    productType,
    masterData.brands,
    masterData.strengths,
    masterData.dosageForms,
    brandId,
    strengthId,
    dosageFormId,
  ]);

  /* Load master data */

  useEffect(() => {
    if (!open) return;
    let active=true;
    const timer=setTimeout(()=>{void searchBrands(brandSearch,productType).then(results=>{if(active)setBrandResults(results);}).catch(()=>{if(active)setError("Unable to search brands.");});},250);
    return ()=>{active=false;clearTimeout(timer);};
  },[open,brandSearch,productType]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    async function loadMasterData() {
      try {
        setLoadingMasterData(true);
        setError("");

        const result = await getProductFormMasterData();

        if (!cancelled) {
          setMasterData(result);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load product form data.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingMasterData(false);
        }
      }
    }

    void loadMasterData();

    return () => {
      cancelled = true;
    };
  }, [open]);


  /* Reset form */

  function resetForm() {
    setProductType("GENERAL");
    setProductName("");
    setDescription("");

    setDepartmentId("");
    setCategoryId("");
    setBrandId("");

    setGenericNameId("");
    setStrengthId("");
    setDosageFormId("");
    setManufacturerId("");
    setMedicineCategoryId("");

    setTrackingPolicy("QUANTITY");

    setBaseUnitId("");
    setExtraUnitId("");
    setExtraConversionFactor("1");

    setExtraUnitPurchase(true);
    setExtraUnitSale(true);
    setMoreUnits([]);

    setAttributeValues({});
    setVariantNameAttributeIds([]);

    setBarcodes([
      {
        barcode_value: "",
        barcode_type: "MANUFACTURER",
        is_primary: true,
      },
    ]);

    setError("");
    setQuickAddType(null);
  }

  function handleClose() {
    if (submitting) return;

    resetForm();
    onClose();
  }

  /* Filter categories by department */
  const selectedProductCategory = masterData.categories.find(
    (category) => category.id === categoryId,
  );
  
  const pharmacyDepartment = masterData.departments.find(d => d.name.trim().toLowerCase() === "pharmacy");
  const effectiveDepartmentId = departmentId ||
    (isEditing ? selectedProductCategory?.department_id : productType === "MEDICINE" ? pharmacyDepartment?.id : "") || "";

      const availableCategories = useMemo(() => {
        if (!effectiveDepartmentId) return [];
      
        return masterData.categories.filter(
          (category) => category.department_id === effectiveDepartmentId,
        );
      }, [masterData.categories, effectiveDepartmentId]);

  /* Filter attributes by category */

  const availableAttributes = useMemo(() => {
    return masterData.attributes.filter(
      (attribute) =>
        attribute.category_id === null ||
        attribute.category_id === categoryId,
    );
  }, [masterData.attributes, categoryId]);

  /* Dropdown options */

  const departmentOptions = useMemo(
    () =>
      masterData.departments.filter(department => productType === "GENERAL" || (isEditing && department.id === effectiveDepartmentId) || department.name.trim().toLowerCase() === "pharmacy").map((department) => ({
        value: department.id,
        label: department.name,
      })),
    [masterData.departments, productType, isEditing, effectiveDepartmentId],
  );

  const categoryOptions = useMemo(
    () =>
      availableCategories.map((category) => ({
        value: category.id,
        label: category.name,
      })),
    [availableCategories],
  );

  const brandOptions = useMemo(
    () => {
      const options=new Map<string,BrandOption>();
      for(const brand of [...masterData.brands,...brandResults]) if(brand.product_type === "BOTH" || brand.product_type === productType || (isEditing && brand.id === brandId)) options.set(brand.id,brand);
      if(product?.brand_id&&product.brand_name&&!options.has(product.brand_id)) options.set(product.brand_id,{id:product.brand_id,name:product.brand_name,product_type:productType});
      return [...options.values()].map((brand) => ({
        value: brand.id,
        label: brand.name,
      }));
    },
    [masterData.brands, brandResults, productType, isEditing, brandId, product],
  );

  const baseUnitOptions = useMemo(
    () =>
      masterData.units.map((unit) => ({
        value: unit.id,
        label: `${unit.name}${unit.symbol ? ` (${unit.symbol})` : ""}`,
      })),
    [masterData.units],
  );

  /* Quick-add button */

  function quickAddButton(type: QuickAddType) {
    return (
      <button
        type="button"
        onClick={() => setQuickAddType(type)}
        className="inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
      >
        <Plus size={14} />
        Add New
      </button>
    );
  }

  /* Quick-add master data */

  async function handleQuickAdd(
    type: QuickAddType,
    values: QuickAddValues,
  ) {
    const name = values.name.trim();
    const description = values.description.trim() || null;

    switch (type) {
      case "department": {
        if (productType === "MEDICINE" && name.toLowerCase() !== "pharmacy") {
          throw new Error("The medicine department must be named Pharmacy.");
        }
        const response = await createDepartment({
          name,
          code: values.code.trim(),
          description,
        });

        const created = response.data;

        setMasterData((previous) => ({
          ...previous,
          departments: [...previous.departments, created],
        }));

        setDepartmentId(created.id);
        setCategoryId("");
        setAttributeValues({});
        setVariantNameAttributeIds([]);
        break;
      }

      case "category": {
        if (!effectiveDepartmentId) {
          throw new Error("Please select a department first.");
        }
        if (values.product_type === "MEDICINE" && effectiveDepartmentId !== pharmacyDepartment?.id) {
          throw new Error("Medicine categories must be in the Pharmacy department.");
        }

        const response = await createProductCategory({
          department_id: effectiveDepartmentId,
          product_type: values.product_type,
          parent_id: null,
          code: values.code.trim() || null,
          name,
          description,
          attributes: values.attributes,
        });

        const created = response.data;

        const attributes = await getProductAttributes();

        setMasterData((previous) => ({
          ...previous,
          attributes,
          categories: [
            ...previous.categories,
            {
              ...created,
              parent_id: created.parent_id ?? null,
              code: created.code ?? null,
              description: created.description ?? null,
            },
          ],
        }));

        setCategoryId(created.id);
        if (created.product_type !== "BOTH" && created.product_type !== productType) {
          setProductType(created.product_type);
          setDepartmentId(effectiveDepartmentId);
          setBrandId("");
        }
        setAttributeValues({});
        setVariantNameAttributeIds([]);
        break;
      }

      case "brand": {
        const response = await createBrand({
          name,
          description,
          product_type: productType,
        });

        const created = response.data;

        setMasterData((previous) => ({
          ...previous,
          brands: [...previous.brands, created],
        }));

        setBrandId(created.id);
        break;
      }

      case "genericName": {
        const response = await createGenericName({ name });
        const created = response.data;

        setMasterData((previous) => ({
          ...previous,
          genericNames: [...previous.genericNames, created],
        }));

        setGenericNameId(created.id);
        break;
      }

      case "strength": {
        const response = await createMedicineStrength({ name });
        const created = response.data;

        setMasterData((previous) => ({
          ...previous,
          strengths: [...previous.strengths, created],
        }));

        setStrengthId(created.id);
        break;
      }

      case "dosageForm": {
        const response = await createDosageForm({ name });
        const created = response.data;

        setMasterData((previous) => ({
          ...previous,
          dosageForms: [...previous.dosageForms, created],
        }));

        setDosageFormId(created.id);
        break;
      }

      case "manufacturer": {
        const response = await createManufacturer({ name });
        const created = response.data;

        setMasterData((previous) => ({
          ...previous,
          manufacturers: [...previous.manufacturers, created],
        }));

        setManufacturerId(created.id);
        break;
      }

      case "medicineCategory": {
        const response = await createMedicineCategory({ name });
        const created = response.data;

        setMasterData((previous) => ({
          ...previous,
          medicineCategories: [...previous.medicineCategories, created],
        }));

        setMedicineCategoryId(created.id);
        break;
      }

      case "baseUnit":
      case "extraUnit": {
        const response = await createUnit({
          name,
          code: values.code.trim(),
          symbol: values.symbol.trim() || null,
          allows_fraction: values.allows_fraction,
        });

        const created = response.data;

        setMasterData((previous) => ({
          ...previous,
          units: [
            ...previous.units,
            {
              ...created,
              symbol: created.symbol ?? null,
              is_active: created.is_active ?? true,
            },
          ],
        }));

        if (type === "baseUnit") {
          setBaseUnitId(created.id);

          if (created.id === extraUnitId) {
            setExtraUnitId("");
          }
        } else if (created.id !== baseUnitId) {
          setExtraUnitId(created.id);
        }

        break;
      }
    }
  }

  /* Attribute functions */

  function updateAttributeValue(attributeId: string, value: string) {
    setAttributeValues((previous) => ({
      ...previous,
      [attributeId]: value,
    }));
  }

  function toggleVariantNameAttribute(attributeId: string) {
    setVariantNameAttributeIds((previous) =>
      previous.includes(attributeId)
        ? previous.filter((id) => id !== attributeId)
        : [...previous, attributeId],
    );
  }

  /* Barcode functions */

  function updateBarcode(
    index: number,
    field: "barcode_value" | "is_primary",
    value: string | boolean,
  ) {
    setBarcodes((previous) =>
      previous.map((barcode, currentIndex) => {
        if (currentIndex !== index) {
          return {
            ...barcode,
            ...(field === "is_primary" && value === true
              ? { is_primary: false }
              : {}),
          };
        }

        return {
          ...barcode,
          [field]: value,
        };
      }),
    );
  }

  function addBarcode() {
    setBarcodes((previous) => [
      ...previous,
      {
        barcode_value: "",
        barcode_type: "MANUFACTURER",
        is_primary: previous.length === 0,
      },
    ]);
  }

  function removeBarcode(index: number) {
    setBarcodes((previous) => {
      const next = previous.filter((_, i) => i !== index);

      if (next.length > 0 && !next.some((item) => item.is_primary)) {
        next[0] = {
          ...next[0],
          is_primary: true,
        };
      }

      return next;
    });
  }

  /* Submit form */

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    /*
     * EDIT MODE
     *
     * Only update basic product information.
     * Do not create a new variant or modify existing medicine details.
     */

    if (isEditing && product) {
      const finalProductName = productName.trim();

      if (!finalProductName) {
        setError("Product name is required.");
        return;
      }

      if (finalProductName.length > 200) {
        setError("Product name cannot exceed 200 characters.");
        return;
      }

      if (!effectiveDepartmentId) {
        setError("Please select a department.");
        return;
      }

      if (!categoryId) {
        setError("Please select a product category.");
        return;
      }

      if (product.product_type === "MEDICINE" && !brandId) {
        setError("A brand is required for a medicine product.");
        return;
      }

      try {
        setSubmitting(true);

        await apiRequest(`/api/products/${encodeURIComponent(product.id)}/complete`, {method:"PUT",body:{product:{name:finalProductName,category_id:categoryId,brand_id:brandId||null,description:description.trim()||null},variants:combinedEditorRef.current?.getChanges() ?? []}});

        resetForm();
        onCreated();
        onClose();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to update product.",
        );
      } finally {
        setSubmitting(false);
      }

      return;
    }

    /*
     * CREATE MODE
     */

    const finalProductName =
      productType === "MEDICINE"
        ? generatedMedicineProductName
        : productName.trim();

    if (!finalProductName) {
      setError(
        productType === "MEDICINE"
          ? "Select a medicine brand, strength, and dosage form to generate the product name."
          : "Product name is required.",
      );
      return;
    }

    if (finalProductName.length > 200) {
      setError("Product name cannot exceed 200 characters.");
      return;
    }

    if (!effectiveDepartmentId) {
      setError(productType === "MEDICINE" ? "Create the Pharmacy department first." : "Please select a department.");
      return;
    }

    if (!categoryId) {
      setError("Please select a product category.");
      return;
    }

    if (!baseUnitId) {
      setError("Please select a base unit.");
      return;
    }

    if (
      productType === "MEDICINE" &&
      (!brandId || !strengthId || !dosageFormId)
    ) {
      setError("Medicine brand, strength, and dosage form are required.");
      return;
    }

    if (extraUnitId && extraUnitId === baseUnitId) {
      setError("The additional unit must be different from the base unit.");
      return;
    }

    if (
      extraUnitId &&
      (!Number.isFinite(Number(extraConversionFactor)) ||
        Number(extraConversionFactor) <= 0)
    ) {
      setError("Enter a valid positive conversion factor.");
      return;
    }

    if (extraUnitId && !extraUnitPurchase && !extraUnitSale) {
      setError("The additional unit must be enabled for purchase or sale.");
      return;
    }

    const selectedUnits = [baseUnitId, ...(extraUnitId ? [extraUnitId] : []), ...moreUnits.map(unit => unit.unitId)];
    if (selectedUnits.some(id => !id) || new Set(selectedUnits).size !== selectedUnits.length || moreUnits.some(unit => !Number.isFinite(Number(unit.factor)) || Number(unit.factor) <= 0 || (!unit.purchase && !unit.sale))) {
      setError("Choose a different unit for each row, enter a positive conversion, and enable purchase or sale.");
      return;
    }

    /* Validate required category attributes */

    {
      for (const attribute of availableAttributes) {
        if (
          attribute.is_required &&
          !attributeValues[attribute.id]?.trim()
        ) {
          setError(`${attribute.name} is required.`);
          return;
        }
      }

      for (const attributeId of variantNameAttributeIds) {
        if (!attributeValues[attributeId]?.trim()) {
          setError(
            "Enter a value for every attribute selected for the variant name.",
          );
          return;
        }
      }
    }

    /* Clean manufacturer barcodes */

    const cleanedBarcodes = barcodes
      .filter((barcode) => barcode.barcode_value.trim())
      .map((barcode) => ({
        barcode_value: barcode.barcode_value.trim(),
        barcode_type: "MANUFACTURER" as const,
        is_primary: barcode.is_primary,
      }));

    const barcodeValues = cleanedBarcodes.map((barcode) =>
      barcode.barcode_value.toUpperCase(),
    );

    if (new Set(barcodeValues).size !== barcodeValues.length) {
      setError("Duplicate barcode values are not allowed.");
      return;
    }

    if (
      cleanedBarcodes.length > 0 &&
      cleanedBarcodes.filter((barcode) => barcode.is_primary).length !== 1
    ) {
      setError("Select exactly one primary barcode.");
      return;
    }

    /* Build units */

    const units = [
      {
        unit_id: baseUnitId,
        conversion_factor: 1,
        is_purchase_unit: true,
        is_sale_unit: true,
      },
      ...(extraUnitId
        ? [
            {
              unit_id: extraUnitId,
              conversion_factor: Number(extraConversionFactor),
              is_purchase_unit: extraUnitPurchase,
              is_sale_unit: extraUnitSale,
            },
          ]
        : []),
      ...moreUnits.map(unit => ({ unit_id: unit.unitId, conversion_factor: Number(unit.factor), is_purchase_unit: unit.purchase, is_sale_unit: unit.sale })),
    ];

    /* Build attributes */

    const attributes = availableAttributes
            .filter((attribute) =>
              attributeValues[attribute.id]?.trim(),
            )
            .map((attribute) => ({
              attribute_definition_id: attribute.id,
              value_text: attributeValues[attribute.id].trim(),
            }));

    /* Common product fields */

    const commonProduct = {
      name: finalProductName,
      category_id: categoryId,
      description: description.trim() || null,
    };

    /* Common variant fields */

    const commonVariant = {
      tracking_policy: trackingPolicy,
      base_unit_id: baseUnitId,
      units,
      attributes,
      variantNameAttributeIds,
      barcodes: cleanedBarcodes,
    };

    let payload: ProductCreateInput;

    if (productType === "MEDICINE") {
      payload = {
        productType: "MEDICINE",
        product: {
          ...commonProduct,
          brand_id: brandId,
        },
        variant: commonVariant,
        medicine: {
          generic_name_id: genericNameId || null,
          strength_id: strengthId,
          dosage_form_id: dosageFormId,
          manufacturer_id: manufacturerId || null,
          category_id: medicineCategoryId || null,
        },
      };
    } else {
      payload = {
        productType: "GENERAL",
        product: {
          ...commonProduct,
          brand_id: brandId || null,
        },
        variant: commonVariant,
      };
    }

    try {
      setSubmitting(true);

      await createProduct(payload);

      resetForm();
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create product.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  /* Styling */

  const inputClass =
    "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";

  const labelClass =
    "mb-1.5 block text-sm font-medium text-gray-700";

  const sectionClass =
    "rounded-xl border border-gray-200 bg-white p-5";

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:p-6">
        <div className="my-auto w-full max-w-4xl overflow-hidden rounded-2xl bg-gray-50 shadow-2xl">
          {/* Header */}

          <div className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-emerald-100 p-2.5 text-emerald-700">
                <Package size={22} />
              </div>

              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {isEditing ? "Edit Product" : "Add New Product"}
                </h2>

                <p className="text-sm text-gray-500">
                  {isEditing
                    ? "Update the basic information of this product"
                    : "Register a product and its first variant"}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-gray-800 disabled:opacity-50"
              aria-label="Close dialog"
            >
              <X size={20} />
            </button>
          </div>

          {loadingMasterData ? (
            <div className="flex min-h-64 items-center justify-center">
              <div className="text-center">
                <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600" />
                <p className="text-sm text-gray-600">
                  Loading product information...
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div className="max-h-[75vh] space-y-5 overflow-y-auto p-6">
                {/* Product type */}

                {!isEditing ? (
                  <section className={sectionClass}>
                    <h3 className="mb-4 font-semibold text-gray-900">
                      1. Product Type
                    </h3>

                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => {if(productType!=="GENERAL"){setProductType("GENERAL");setDepartmentId("");setCategoryId("");setBrandId("");setAttributeValues({});setVariantNameAttributeIds([]);}}}
                        className={`rounded-xl border p-4 text-left transition ${
                          productType === "GENERAL"
                            ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500"
                            : "border-gray-200 bg-white hover:border-gray-300"
                        }`}
                      >
                        <p className="font-semibold text-gray-900">
                          General Product
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          Grocery, beverages, cosmetics, electronics, etc.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {if(productType!=="MEDICINE"){setProductType("MEDICINE");setDepartmentId("");setCategoryId("");setBrandId("");setAttributeValues({});setVariantNameAttributeIds([]);}}}
                        className={`rounded-xl border p-4 text-left transition ${
                          productType === "MEDICINE"
                            ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500"
                            : "border-gray-200 bg-white hover:border-gray-300"
                        }`}
                      >
                        <p className="font-semibold text-gray-900">
                          Medicine
                        </p>
                        <p className="mt-1 text-xs text-gray-500">
                          Pharmaceutical products with medicine details.
                        </p>
                      </button>
                    </div>
                  </section>
                ) : (
                  <section className={sectionClass}>
                    <h3 className="mb-3 font-semibold text-gray-900">
                      Product Type
                    </h3>

                    <span className="inline-flex rounded-lg bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700">
                      {productType === "MEDICINE"
                        ? "Medicine"
                        : "General Product"}
                    </span>

                    <p className="mt-2 text-xs text-gray-500">
                      Product type cannot be changed after creation.
                    </p>
                  </section>
                )}

                {/* Basic information */}

                <section className={sectionClass}>
                  <h3 className="mb-4 font-semibold text-gray-900">
                    {isEditing ? "Basic Information" : "2. Basic Information"}
                  </h3>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Product Name *</label>

                      <input
                        value={
                          !isEditing && productType === "MEDICINE"
                            ? generatedMedicineProductName
                            : productName
                        }
                        onChange={(event) =>
                          setProductName(event.target.value)
                        }
                        readOnly={!isEditing && productType === "MEDICINE"}
                        className={`${inputClass} ${
                          !isEditing && productType === "MEDICINE"
                            ? "cursor-not-allowed bg-gray-100 font-medium text-gray-700"
                            : ""
                        }`}
                        placeholder={
                          !isEditing && productType === "MEDICINE"
                            ? "Select brand, strength, and dosage form"
                            : "Enter product name"
                        }
                        maxLength={200}
                        required
                      />

                      {!isEditing && productType === "MEDICINE" && (
                        <p className="mt-1.5 text-xs text-gray-500">
                          Generated automatically from the selected brand,
                          strength, and dosage form.
                        </p>
                      )}
                    </div>

                    {/* Department */}

                    <div>
                      <label className={labelClass}>Department *</label>

                      <div className="flex gap-2">
                        <div className="min-w-0 flex-1">
                          <SearchableSelect
                            options={departmentOptions}
                            value={effectiveDepartmentId}
                            onChange={(value) => {
                              if (value === effectiveDepartmentId) return;
                              setDepartmentId(value);
                              setCategoryId("");
                              setAttributeValues({});
                              setVariantNameAttributeIds([]);
                            }}
                            placeholder="Select department"
                            searchPlaceholder="Search departments..."
                          />
                        </div>

                        {!isEditing && quickAddButton("department")}
                      </div>
                      {!isEditing && productType === "MEDICINE" && !pharmacyDepartment && <p className="mt-1 text-xs text-amber-700">Create a department named Pharmacy to add medicine products.</p>}
                    </div>

                    {/* Product category */}

                    <div>
                      <label className={labelClass}>
                        Product Category *
                      </label>

                      <div className="flex gap-2">
                        <div className="min-w-0 flex-1">
                          <SearchableSelect
                            options={categoryOptions}
                            value={categoryId}
                            onChange={(value) => {
                              const category = masterData.categories.find(item => item.id === value);
                              if (category && category.product_type !== "BOTH" && category.product_type !== productType) {
                                if (isEditing) { setError("This category does not match the existing product type."); return; }
                                if (category.product_type === "MEDICINE" && effectiveDepartmentId !== pharmacyDepartment?.id) { setError("Medicine categories must be in the Pharmacy department."); return; }
                                setProductType(category.product_type);
                                setDepartmentId(effectiveDepartmentId);
                                setBrandId("");
                              }
                              setError("");
                              setCategoryId(value);
                              setAttributeValues({});
                              setVariantNameAttributeIds([]);
                            }}
                            placeholder={
                              effectiveDepartmentId
                                ? "Select category"
                                : "Select department first"
                            }
                            searchPlaceholder="Search categories..."
                            disabled={!effectiveDepartmentId}
                          />
                        </div>

                        {!isEditing && quickAddButton("category")}
                      </div>
                      {selectedProductCategory && <p className="mt-1 text-xs text-gray-500">Category type: {selectedProductCategory.product_type === "BOTH" ? "Medicine and general products (choose product type above)" : selectedProductCategory.product_type === "MEDICINE" ? "Medicine" : "General product"}.</p>}
                      {categoryId && <div className="mt-2"><CategoryAttributeManager key={categoryId} categoryId={categoryId} onChanged={() => { void getProductAttributes().then(attributes => setMasterData(previous => ({...previous, attributes}))).catch(() => setError("Attributes changed, but the list could not be refreshed. Reopen the product form.")); }}/></div>}
                    </div>

                    {/* Brand */}

                    <div>
                      <label className={labelClass}>
                        Brand{" "}
                        {productType === "MEDICINE" ? "*" : "(Optional)"}
                      </label>

                      <div className="flex gap-2">
                        <div className="min-w-0 flex-1">
                          <SearchableSelect
                            options={brandOptions}
                            value={brandId}
                            onChange={(value)=>{const selected=brandResults.find(item=>item.id===value);if(selected)setMasterData(previous=>({...previous,brands:[...previous.brands.filter(item=>item.id!==value),selected]}));setBrandId(value);}}
                            onSearchChange={setBrandSearch}
                            placeholder="Select brand"
                            searchPlaceholder="Search brands..."
                            allowClear
                          />
                        </div>

                        {!isEditing && quickAddButton("brand")}
                      </div>
                    </div>

                    {/* Description */}

                    <div className="sm:col-span-2">
                      <label className={labelClass}>Description</label>

                      <textarea
                        value={description}
                        onChange={(event) =>
                          setDescription(event.target.value)
                        }
                        className={inputClass}
                        rows={3}
                        maxLength={1000}
                        placeholder="Optional product description"
                      />
                    </div>
                  </div>
                </section>

                {/* EDIT MODE INFORMATION */}

                {isEditing && (
                  <section className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                    <p className="text-sm font-semibold text-blue-900">
                      Saving product changes
                    </p>
                    <p className="mt-1 text-sm text-blue-800">
                      Save Changes applies product details, variant attributes,
                      and units together. Product and variant IDs and barcodes
                      stay unchanged. Base units can be changed before stock
                      or transaction records exist.
                    </p>
                  </section>
                )}

                {isEditing && product?.variants && <ProductCombinedEditor ref={combinedEditorRef} variants={product.variants} units={masterData.units} definitions={masterData.attributes} categoryId={categoryId} masters={masterData} />}

                {/* CREATE-ONLY SECTIONS */}

                {!isEditing && (
                  <>
                    {/* Medicine information */}

                    {productType === "MEDICINE" && (
                      <section className={sectionClass}>
                        <h3 className="mb-4 font-semibold text-gray-900">
                          3. Medicine Information
                        </h3>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <label className={labelClass}>Generic Name</label>

                            <div className="flex gap-2">
                              <SearchableSelect value={genericNameId} onChange={setGenericNameId} options={masterData.genericNames.map(item => ({value: item.id, label: item.name}))} placeholder="Select generic name" searchPlaceholder="Search generic names..." allowClear />

                              {quickAddButton("genericName")}
                            </div>
                          </div>

                          <div>
                            <label className={labelClass}>Strength *</label>

                            <div className="flex gap-2">
                              <SearchableSelect value={strengthId} onChange={setStrengthId} options={masterData.strengths.map(item => ({value: item.id, label: item.name}))} placeholder="Select strength" searchPlaceholder="Search strengths..." />

                              {quickAddButton("strength")}
                            </div>
                          </div>

                          <div>
                            <label className={labelClass}>
                              Dosage Form *
                            </label>

                            <div className="flex gap-2">
                              <SearchableSelect value={dosageFormId} onChange={setDosageFormId} options={masterData.dosageForms.map(item => ({value: item.id, label: item.name}))} placeholder="Select dosage form" searchPlaceholder="Search dosage forms..." />

                              {quickAddButton("dosageForm")}
                            </div>
                          </div>

                          <div>
                            <label className={labelClass}>
                              Manufacturer
                            </label>

                            <div className="flex gap-2">
                              <SearchableSelect value={manufacturerId} onChange={setManufacturerId} options={masterData.manufacturers.map(item => ({value: item.id, label: item.name}))} placeholder="Select manufacturer" searchPlaceholder="Search manufacturers..." allowClear />

                              {quickAddButton("manufacturer")}
                            </div>
                          </div>

                          <div className="sm:col-span-2">
                            <label className={labelClass}>
                              Medicine Category
                            </label>

                            <div className="flex gap-2">
                              <SearchableSelect value={medicineCategoryId} onChange={setMedicineCategoryId} options={masterData.medicineCategories.map(item => ({value: item.id, label: item.name}))} placeholder="Select medicine category" searchPlaceholder="Search medicine categories..." allowClear />

                              {quickAddButton("medicineCategory")}
                            </div>
                          </div>
                        </div>
                      </section>
                    )}

                    {/* Variant information */}

                    <section className={sectionClass}>
                      <h3 className="mb-4 font-semibold text-gray-900">
                        {productType === "MEDICINE"
                          ? "4. First Variant"
                          : "3. First Variant"}
                      </h3>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className={labelClass}>SKU Code</label>

                          <div className="rounded-lg border border-dashed border-emerald-300 bg-emerald-50 px-3 py-3">
                            <p className="text-sm font-medium text-emerald-800">
                              Automatically generated
                            </p>
                            <p className="mt-1 text-xs text-emerald-700">
                              The system generates a unique SKU using the
                              product name, variant name, and sequence number.
                            </p>
                          </div>
                        </div>

                        <div>
                          <label className={labelClass}>
                            Tracking Policy *
                          </label>

                          <select
                            value={trackingPolicy}
                            onChange={(event) =>
                              setTrackingPolicy(
                                event.target.value as ProductTrackingPolicy,
                              )
                            }
                            className={inputClass}
                          >
                            <option value="QUANTITY">Quantity</option>
                            <option value="BATCH">Batch</option>
                            <option value="BATCH_EXPIRY">
                              Batch + Expiry
                            </option>
                            <option value="SERIAL">Serial Number</option>
                          </select>
                        </div>

                        <div>
                          <label className={labelClass}>Base Unit *</label>

                          <div className="flex gap-2">
                            <div className="min-w-0 flex-1">
                              <SearchableSelect
                                options={baseUnitOptions}
                                value={baseUnitId}
                                onChange={(value) => {
                                  setBaseUnitId(value);

                                  if (value === extraUnitId) {
                                    setExtraUnitId("");
                                  }
                                }}
                                placeholder="Select base unit"
                                searchPlaceholder="Search units..."
                              />
                            </div>

                            {quickAddButton("baseUnit")}
                          </div>

                          <p className="mt-1 text-xs text-gray-500">
                            Base unit always has a conversion factor of 1.
                          </p>
                        </div>
                      </div>

                      {/* Additional unit */}

                      <div className="mt-5 border-t border-gray-200 pt-4">
                        <h4 className="mb-3 text-sm font-semibold text-gray-800">
                          Additional Units (Optional)
                        </h4>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div>
                            <label className={labelClass}>Unit</label>

                            <div className="flex gap-2">
                              <select
                                value={extraUnitId}
                                onChange={(event) =>
                                  setExtraUnitId(event.target.value)
                                }
                                className={`${inputClass} min-w-0 flex-1`}
                              >
                                <option value="">No additional unit</option>
                                {masterData.units
                                  .filter((unit) => unit.id !== baseUnitId)
                                  .map((unit) => (
                                    <option key={unit.id} value={unit.id}>
                                      {unit.name}
                                      {unit.symbol ? ` (${unit.symbol})` : ""}
                                    </option>
                                  ))}
                              </select>

                              {quickAddButton("extraUnit")}
                            </div>
                          </div>

                          <div>
                            <label className={labelClass}>
                              Conversion Factor
                            </label>

                            <input
                              type="number"
                              min="0.000001"
                              step="any"
                              value={extraConversionFactor}
                              onChange={(event) =>
                                setExtraConversionFactor(event.target.value)
                              }
                              className={inputClass}
                              disabled={!extraUnitId}
                            />
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-5">
                          <label className="flex items-center gap-2 text-sm text-gray-700">
                            <input
                              type="checkbox"
                              checked={extraUnitPurchase}
                              onChange={(event) =>
                                setExtraUnitPurchase(event.target.checked)
                              }
                              disabled={!extraUnitId}
                              className="rounded border-gray-300 text-emerald-600"
                            />
                            Purchase unit
                          </label>

                          <label className="flex items-center gap-2 text-sm text-gray-700">
                            <input
                              type="checkbox"
                              checked={extraUnitSale}
                              onChange={(event) =>
                                setExtraUnitSale(event.target.checked)
                              }
                              disabled={!extraUnitId}
                              className="rounded border-gray-300 text-emerald-600"
                            />
                            Sale unit
                          </label>
                        </div>

                        <p className="mt-2 text-xs text-gray-500">
                          Example: 1 Box = 10 Strips. The conversion factor is
                          10 when the base unit is Strip and the additional
                          unit is Box.
                        </p>
                        {moreUnits.map((unit, index) => (
                          <div key={index} className="mt-3 flex flex-wrap items-end gap-3">
                            <label className="min-w-40 flex-1 text-sm">Additional unit<select className={inputClass} value={unit.unitId} onChange={event => setMoreUnits(rows => rows.map((row, i) => i === index ? {...row, unitId:event.target.value} : row))}><option value="">Select unit</option>{masterData.units.filter(option => option.id !== baseUnitId).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
                            <label className="min-w-40 flex-1 text-sm">Base units per unit<input className={inputClass} type="number" min="0.00000001" step="any" value={unit.factor} onChange={event => setMoreUnits(rows => rows.map((row, i) => i === index ? {...row, factor:event.target.value} : row))}/></label>
                            <div className="flex h-10 items-center gap-4">
                              <label className="inline-flex items-center gap-2 whitespace-nowrap text-sm"><input type="checkbox" checked={unit.purchase} onChange={event => setMoreUnits(rows => rows.map((row, i) => i === index ? {...row, purchase:event.target.checked} : row))}/> Purchase</label>
                              <label className="inline-flex items-center gap-2 whitespace-nowrap text-sm"><input type="checkbox" checked={unit.sale} onChange={event => setMoreUnits(rows => rows.map((row, i) => i === index ? {...row, sale:event.target.checked} : row))}/> Sale</label>
                              <button type="button" onClick={() => setMoreUnits(rows => rows.filter((_, i) => i !== index))} className="rounded border px-3 py-2 text-sm">Remove</button>
                            </div>
                          </div>
                        ))}
                        <button type="button" onClick={() => setMoreUnits(rows => [...rows, {unitId:"",factor:"1",purchase:true,sale:true}])} className="mt-3 rounded border px-3 py-2 text-sm">Add another unit</button>
                        <p className="mt-2 text-xs text-gray-500">Enter every conversion in base units. For example, a box of 12 strips of 12 tablets is 144 tablets per box.</p>
                      </div>
                    </section>

                    {/* Category and global attributes */}

                    {(
                      <section className={sectionClass}>
                        <h3 className="mb-2 font-semibold text-gray-900">
                          4. Variant Attributes
                        </h3>

                        <p className="mb-4 text-sm text-gray-500">
                          Enter the attributes for this variant. {productType === "GENERAL" ? "Select which attributes should appear in its generated variant name." : "Medicine variant names are generated from medicine details."}
                        </p>

                        {availableAttributes.length === 0 ? (
                          <p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-500">
                            No global or category-specific attributes are
                            available for this category.
                          </p>
                        ) : (
                          <div className="space-y-4">
                            {availableAttributes.map((attribute) => (
                              <div
                                key={attribute.id}
                                className="grid gap-3 rounded-lg border border-gray-200 p-3 sm:grid-cols-2"
                              >
                                <div>
                                  <label className={labelClass}>
                                    {attribute.name}
                                    {attribute.is_required ? " *" : ""}
                                    {attribute.unit_label
                                      ? ` (${attribute.unit_label})`
                                      : ""}
                                  </label>

                                  {attribute.data_type === "BOOLEAN" ? (
                                    <select
                                      value={
                                        attributeValues[attribute.id] ?? ""
                                      }
                                      onChange={(event) =>
                                        updateAttributeValue(
                                          attribute.id,
                                          event.target.value,
                                        )
                                      }
                                      className={inputClass}
                                    >
                                      <option value="">Select value</option>
                                      <option value="true">Yes</option>
                                      <option value="false">No</option>
                                    </select>
                                  ) : (
                                    <input
                                      type={
                                        attribute.data_type === "NUMBER"
                                          ? "number"
                                          : attribute.data_type === "DATE"
                                            ? "date"
                                            : "text"
                                      }
                                      value={
                                        attributeValues[attribute.id] ?? ""
                                      }
                                      onChange={(event) =>
                                        updateAttributeValue(
                                          attribute.id,
                                          event.target.value,
                                        )
                                      }
                                      className={inputClass}
                                      required={attribute.is_required}
                                    />
                                  )}
                                </div>

                                {productType === "GENERAL" && <div className="flex items-center">
                                  <label className="flex items-center gap-2 text-sm text-gray-700">
                                    <input
                                      type="checkbox"
                                      checked={variantNameAttributeIds.includes(
                                        attribute.id,
                                      )}
                                      onChange={() =>
                                        toggleVariantNameAttribute(
                                          attribute.id,
                                        )
                                      }
                                      className="rounded border-gray-300 text-emerald-600"
                                    />
                                    Include in variant name
                                  </label>
                                </div>}
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    )}

                    {/* Manufacturer barcodes */}

                    <section className={sectionClass}>
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <div>
                          <h3 className="font-semibold text-gray-900">
                            5. Manufacturer Barcodes
                          </h3>
                          <p className="mt-1 text-xs text-gray-500">
                            Scan or enter the barcode printed by the
                            manufacturer. Your system will generate an
                            internal barcode automatically.
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={addBarcode}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 px-3 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
                        >
                          <Plus size={16} />
                          Add Barcode
                        </button>
                      </div>

                      <div className="space-y-3">
                        {barcodes.map((barcode, index) => (
                          <div
                            key={index}
                            className="grid items-end gap-3 sm:grid-cols-[1fr_auto_auto]"
                          >
                            <div>
                              <label className={labelClass}>
                                Manufacturer Barcode
                              </label>

                              <input
                                value={barcode.barcode_value}
                                onChange={(event) =>
                                  updateBarcode(
                                    index,
                                    "barcode_value",
                                    event.target.value,
                                  )
                                }
                                className={inputClass}
                                placeholder="Scan or enter manufacturer barcode"
                                maxLength={150}
                              />
                            </div>

                            <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
                              <input
                                type="radio"
                                name="primary-barcode"
                                checked={barcode.is_primary}
                                onChange={() =>
                                  updateBarcode(index, "is_primary", true)
                                }
                                className="text-emerald-600"
                              />
                              Primary
                            </label>

                            <button
                              type="button"
                              onClick={() => removeBarcode(index)}
                              className="mb-1 rounded-lg p-2 text-red-500 transition hover:bg-red-50"
                              aria-label="Remove barcode"
                            >
                              <Trash2 size={18} />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3">
                        <p className="text-sm font-medium text-blue-800">
                          Automatic internal barcode
                        </p>
                        <p className="mt-1 text-xs text-blue-700">
                          When you create this product, the system
                          automatically generates a unique internal barcode
                          using your pharmacy name. You do not need to enter
                          one manually.
                        </p>
                      </div>
                    </section>
                  </>
                )}

                {/* Error message */}

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                  >
                    {error}
                  </div>
                )}
              </div>

              {/* Footer */}

              <div className="flex flex-col-reverse gap-3 border-t border-gray-200 bg-white px-6 py-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={submitting}
                  className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={submitting || loadingMasterData}
                  className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting
                    ? isEditing
                      ? "Saving Changes..."
                      : "Creating Product..."
                    : isEditing
                      ? "Save Changes"
                      : "Create Product"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Quick-add dialog: creation only */}

      {!isEditing && quickAddType && (
        <MasterDataQuickAddDialog
          type={quickAddType}
          departmentId={effectiveDepartmentId}
          productType={productType}
          onClose={() => setQuickAddType(null)}
          onSave={handleQuickAdd}
        />
      )}
    </>
  );
}
