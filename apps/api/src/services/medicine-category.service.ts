
import * as medicineCategoryRepository from "../repositories/medicine-category.repository.js";

import type {
  CreateMedicineCategoryInput,
  UpdateMedicineCategoryInput,
} from "../validators/medicine-category.validator.js";

function handleDatabaseError(error: unknown): never {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  ) {
    throw new Error("MEDICINE_CATEGORY_ALREADY_EXISTS");
  }

  throw error;
}

// CREATE
export async function addMedicineCategory(
  input: CreateMedicineCategoryInput
) {
  try {
    return await medicineCategoryRepository.createMedicineCategory(input);
  } catch (error) {
    handleDatabaseError(error);
  }
}

// GET ACTIVE LIST
export async function getActiveMedicineCategories(
  search: string,
  page: number,
  limit: number
) {
  return medicineCategoryRepository.findActiveMedicineCategories(
    search,
    page,
    limit
  );
}

// GET ONE
export async function getMedicineCategoryById(id: string) {
  return medicineCategoryRepository.findMedicineCategoryById(id);
}

// UPDATE
export async function editMedicineCategory(
  id: string,
  input: UpdateMedicineCategoryInput
) {
  try {
    return await medicineCategoryRepository.updateMedicineCategory(
      id,
      input
    );
  } catch (error) {
    handleDatabaseError(error);
  }
}

// DEACTIVATE
export async function deactivateMedicineCategory(id: string) {
  return medicineCategoryRepository.deactivateMedicineCategory(id);
}

// ACTIVATE
export async function activateMedicineCategory(id: string) {
  return medicineCategoryRepository.activateMedicineCategory(id);
}

// SOFT DELETE
export async function deleteMedicineCategory(id: string) {
  return medicineCategoryRepository.softDeleteMedicineCategory(id);
}

// GET DELETED LIST
export async function getDeletedMedicineCategories() {
  return medicineCategoryRepository.findDeletedMedicineCategories();
}

// RESTORE
export async function restoreMedicineCategory(id: string) {
  try {
    return await medicineCategoryRepository.restoreMedicineCategory(id);
  } catch (error) {
    handleDatabaseError(error);
  }
}
