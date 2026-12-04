
import * as medicineStrengthRepository from "../repositories/medicine-strength.repository.js";

import type {
  CreateMedicineStrengthInput,
  UpdateMedicineStrengthInput,
} from "../validators/medicine-strength.validator.js";

function handleDatabaseError(error: unknown): never {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  ) {
    throw new Error("MEDICINE_STRENGTH_ALREADY_EXISTS");
  }

  throw error;
}

// CREATE
export async function addMedicineStrength(
  input: CreateMedicineStrengthInput
) {
  try {
    return await medicineStrengthRepository.createMedicineStrength(input);
  } catch (error) {
    handleDatabaseError(error);
  }
}

// GET ACTIVE LIST
export async function getActiveMedicineStrengths(
  search: string,
  page: number,
  limit: number
) {
  return medicineStrengthRepository.findActiveMedicineStrengths(
    search,
    page,
    limit
  );
}

// GET ONE
export async function getMedicineStrengthById(id: string) {
  return medicineStrengthRepository.findMedicineStrengthById(id);
}

// UPDATE
export async function editMedicineStrength(
  id: string,
  input: UpdateMedicineStrengthInput
) {
  try {
    return await medicineStrengthRepository.updateMedicineStrength(
      id,
      input
    );
  } catch (error) {
    handleDatabaseError(error);
  }
}

// DEACTIVATE
export async function deactivateMedicineStrength(id: string) {
  return medicineStrengthRepository.deactivateMedicineStrength(id);
}

// ACTIVATE
export async function activateMedicineStrength(id: string) {
  return medicineStrengthRepository.activateMedicineStrength(id);
}

// SOFT DELETE
export async function deleteMedicineStrength(id: string) {
  return medicineStrengthRepository.softDeleteMedicineStrength(id);
}

// GET DELETED LIST
export async function getDeletedMedicineStrengths() {
  return medicineStrengthRepository.findDeletedMedicineStrengths();
}

// RESTORE
export async function restoreMedicineStrength(id: string) {
  try {
    return await medicineStrengthRepository.restoreMedicineStrength(id);
  } catch (error) {
    handleDatabaseError(error);
  }
}
