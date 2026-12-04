
import * as dosageFormRepository from "../repositories/dosage-form.repository.js";

import type {
  CreateDosageFormInput,
  UpdateDosageFormInput,
} from "../validators/dosage-form.validator.js";

function handleDatabaseError(error: unknown): never {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  ) {
    throw new Error("DOSAGE_FORM_ALREADY_EXISTS");
  }

  throw error;
}

// CREATE
export async function addDosageForm(input: CreateDosageFormInput) {
  try {
    return await dosageFormRepository.createDosageForm(input);
  } catch (error) {
    handleDatabaseError(error);
  }
}

// GET ACTIVE LIST
export async function getActiveDosageForms(
  search: string,
  page: number,
  limit: number
) {
  return dosageFormRepository.findActiveDosageForms(
    search,
    page,
    limit
  );
}

// GET ONE
export async function getDosageFormById(id: string) {
  return dosageFormRepository.findDosageFormById(id);
}

// UPDATE
export async function editDosageForm(
  id: string,
  input: UpdateDosageFormInput
) {
  try {
    return await dosageFormRepository.updateDosageForm(id, input);
  } catch (error) {
    handleDatabaseError(error);
  }
}

// DEACTIVATE
export async function deactivateDosageForm(id: string) {
  return dosageFormRepository.deactivateDosageForm(id);
}

// ACTIVATE
export async function activateDosageForm(id: string) {
  return dosageFormRepository.activateDosageForm(id);
}

// SOFT DELETE
export async function deleteDosageForm(id: string) {
  return dosageFormRepository.softDeleteDosageForm(id);
}

// GET DELETED LIST
export async function getDeletedDosageForms() {
  return dosageFormRepository.findDeletedDosageForms();
}

// RESTORE
export async function restoreDosageForm(id: string) {
  try {
    return await dosageFormRepository.restoreDosageForm(id);
  } catch (error) {
    handleDatabaseError(error);
  }
}
