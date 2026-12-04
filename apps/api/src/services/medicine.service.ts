
import * as medicineRepository from "../repositories/medicine.repository.js";

import { withTransaction } from "../utils/with-transaction.js";

import { createAuditLog } from "./audit-log.service.js";

import type {
  CreateMedicineInput,
  UpdateMedicineInput,
  MedicineRecordInput,
  MedicineUpdateRecord,
  MedicineQueryParams,
  MedicineRow,
  MedicineListResult,
  MasterRecord,
} from "../types/medicine.types.js";

import type { MasterTable } from "../repositories/medicine.repository.js";

// --------------------------------------------------
// CUSTOM SERVICE ERROR
// --------------------------------------------------

export class MedicineServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "MedicineServiceError";
    this.statusCode = statusCode;
  }
}

// --------------------------------------------------
// MASTER RECORD VALIDATION
// --------------------------------------------------

async function requireMasterRecord(
  table: MasterTable,
  id: string
): Promise<MasterRecord> {
  const masterRecord =
    await medicineRepository.findActiveLibraryValue(table, id);

  if (!masterRecord) {
    throw new MedicineServiceError(
      `Selected master record does not exist or is inactive in ${table}.`,
      400
    );
  }

  return masterRecord;
}

// --------------------------------------------------
// OPTIONAL MASTER ID RESOLUTION
// --------------------------------------------------

/**
 * undefined = keep existing ID
 * null      = clear existing reference
 * UUID      = validate and use selected master record
 */
async function resolveOptionalMasterId(
  table: MasterTable,
  value: string | null | undefined,
  currentValue: string | null
): Promise<string | null> {
  if (value === undefined) {
    return currentValue;
  }

  if (value === null) {
    return null;
  }

  const masterRecord = await requireMasterRecord(table, value);

  return masterRecord.id;
}

// --------------------------------------------------
// CREATE MEDICINE
// --------------------------------------------------

export async function createMedicine(
  input: CreateMedicineInput
): Promise<MedicineRow> {
  const genericName =
    input.generic_name_id == null
      ? null
      : await requireMasterRecord(
          "generic_names",
          input.generic_name_id
        );

  const strength = await requireMasterRecord(
    "medicine_strengths",
    input.strength_id
  );

  const dosageForm = await requireMasterRecord(
    "dosage_forms",
    input.dosage_form_id
  );

  const manufacturer =
    input.manufacturer_id == null
      ? null
      : await requireMasterRecord(
          "manufacturers",
          input.manufacturer_id
        );

  const category =
    input.category_id == null
      ? null
      : await requireMasterRecord(
          "medicine_categories",
          input.category_id
        );

  const medicineData: MedicineRecordInput = {
    product_code: input.product_code,
    brand_name: input.brand_name.trim(),

    generic_name_id: genericName?.id ?? null,
    strength_id: strength.id,
    dosage_form_id: dosageForm.id,
    manufacturer_id: manufacturer?.id ?? null,
    category_id: category?.id ?? null,

    barcode: input.barcode?.trim() || null,
  };

  return withTransaction(async (client) => {
    const medicine = await medicineRepository.createMedicine(
      client,
      medicineData
    );

    await createAuditLog(client, {
      tableName: "medicines",
      recordId: medicine.id,
      action: "CREATE",
      newValues: { ...medicine },
    });

    return medicine;
  });
}

// --------------------------------------------------
// GET ONE MEDICINE
// --------------------------------------------------

export async function getMedicineById(
  id: string
): Promise<MedicineRow> {
  const medicine = await medicineRepository.findMedicineById(id);

  if (!medicine) {
    throw new MedicineServiceError(
      "Medicine not found.",
      404
    );
  }

  return medicine;
}

// --------------------------------------------------
// SEARCH MEDICINES
// --------------------------------------------------

export async function getMedicines(
  params: MedicineQueryParams
): Promise<MedicineListResult> {
  return medicineRepository.findMedicines(
    params.search,
    params.page,
    params.limit,
    params.include_inactive
  );
}

// --------------------------------------------------
// UPDATE MEDICINE
// --------------------------------------------------

export async function updateMedicine(
  id: string,
  input: UpdateMedicineInput
): Promise<MedicineRow> {
  return withTransaction(async (client) => {
    // 1. Lock and retrieve the current medicine.

    const current =
      await medicineRepository.findMedicineByIdForUpdate(
        client,
        id
      );

    if (!current) {
      throw new MedicineServiceError(
        "Medicine not found.",
        404
      );
    }

    // 2. Resolve updated values.

    const brandName = (
      input.brand_name ?? current.brand_name
    ).trim();

    const strength =
      input.strength_id === undefined
        ? current.strength_id
        : (
            await requireMasterRecord(
              "medicine_strengths",
              input.strength_id
            )
          ).id;

    const dosageForm =
      input.dosage_form_id === undefined
        ? current.dosage_form_id
        : (
            await requireMasterRecord(
              "dosage_forms",
              input.dosage_form_id
            )
          ).id;

    const genericName = await resolveOptionalMasterId(
      "generic_names",
      input.generic_name_id,
      current.generic_name_id
    );

    const manufacturer = await resolveOptionalMasterId(
      "manufacturers",
      input.manufacturer_id,
      current.manufacturer_id
    );

    const category = await resolveOptionalMasterId(
      "medicine_categories",
      input.category_id,
      current.category_id
    );

    const barcode =
      input.barcode === undefined
        ? current.barcode
        : input.barcode?.trim() || null;

    // 3. Prepare updated medicine data.

    const medicineData: MedicineUpdateRecord = {
      product_code:
        input.product_code ?? current.product_code,

      brand_name: brandName,

      generic_name_id: genericName,
      strength_id: strength,
      dosage_form_id: dosageForm,
      manufacturer_id: manufacturer,
      category_id: category,

      barcode,
    };

    // 4. Update medicine.

    const updated = await medicineRepository.updateMedicine(
      client,
      id,
      medicineData
    );

    if (!updated) {
      throw new MedicineServiceError(
        "Medicine not found.",
        404
      );
    }

    // 5. Record audit history.

    await createAuditLog(client, {
      tableName: "medicines",
      recordId: id,
      action: "UPDATE",
      oldValues: { ...current },
      newValues: { ...updated },
    });

    return updated;
  });
}

// --------------------------------------------------
// ACTIVATE / DEACTIVATE MEDICINE
// --------------------------------------------------

async function changeMedicineStatus(
  id: string,
  isActive: boolean
): Promise<MedicineRow> {
  return withTransaction(async (client) => {
    const current =
      await medicineRepository.findMedicineByIdForUpdate(
        client,
        id
      );

    if (!current) {
      throw new MedicineServiceError(
        "Medicine not found.",
        404
      );
    }

    if (current.is_active === isActive) {
      return current;
    }

    const updated =
      await medicineRepository.setMedicineStatus(
        client,
        id,
        isActive
      );

    if (!updated) {
      throw new MedicineServiceError(
        "Medicine not found.",
        404
      );
    }

    await createAuditLog(client, {
      tableName: "medicines",
      recordId: id,
      action: isActive ? "ACTIVATE" : "DEACTIVATE",
      oldValues: { ...current },
      newValues: { ...updated },
    });

    return updated;
  });
}

export async function activateMedicine(
  id: string
): Promise<MedicineRow> {
  return changeMedicineStatus(id, true);
}

export async function deactivateMedicine(
  id: string
): Promise<MedicineRow> {
  return changeMedicineStatus(id, false);
}

// --------------------------------------------------
// SOFT DELETE MEDICINE
// --------------------------------------------------

export async function deleteMedicine(
  id: string
): Promise<MedicineRow> {
  return withTransaction(async (client) => {
    const current =
      await medicineRepository.findMedicineByIdForUpdate(
        client,
        id
      );

    if (!current) {
      throw new MedicineServiceError(
        "Medicine not found.",
        404
      );
    }

    const deleted =
      await medicineRepository.softDeleteMedicine(
        client,
        id
      );

    if (!deleted) {
      throw new MedicineServiceError(
        "Medicine not found.",
        404
      );
    }

    await createAuditLog(client, {
      tableName: "medicines",
      recordId: id,
      action: "DELETE",
      oldValues: { ...current },
      newValues: { ...deleted },
    });

    return deleted;
  });
}

// --------------------------------------------------
// GET DELETED MEDICINES
// --------------------------------------------------

export async function getDeletedMedicines(
  search: string,
  page: number,
  limit: number
): Promise<MedicineListResult> {
  return medicineRepository.findDeletedMedicines(
    search,
    page,
    limit
  );
}

// --------------------------------------------------
// RESTORE MEDICINE
// --------------------------------------------------

export async function restoreMedicine(
  id: string
): Promise<MedicineRow> {
  return withTransaction(async (client) => {
    const current =
      await medicineRepository.findDeletedMedicineByIdForUpdate(
        client,
        id
      );

    if (!current) {
      throw new MedicineServiceError(
        "Deleted medicine not found.",
        404
      );
    }

    const restored =
      await medicineRepository.restoreMedicine(
        client,
        id
      );

    if (!restored) {
      throw new MedicineServiceError(
        "Deleted medicine not found.",
        404
      );
    }

    await createAuditLog(client, {
      tableName: "medicines",
      recordId: id,
      action: "RESTORE",
      oldValues: { ...current },
      newValues: { ...restored },
    });

    return restored;
  });
}
