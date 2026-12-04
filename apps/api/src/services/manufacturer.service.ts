
import * as manufacturerRepository from "../repositories/manufacturer.repository.js";

import type {
  CreateManufacturerInput,
  UpdateManufacturerInput,
} from "../validators/manufacturer.validator.js";

function handleDatabaseError(error: unknown): never {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  ) {
    throw new Error("MANUFACTURER_ALREADY_EXISTS");
  }

  throw error;
}

// CREATE
export async function addManufacturer(input: CreateManufacturerInput) {
  try {
    return await manufacturerRepository.createManufacturer(input);
  } catch (error) {
    handleDatabaseError(error);
  }
}

// GET ACTIVE LIST
export async function getActiveManufacturers(
  search: string,
  page: number,
  limit: number
) {
  return manufacturerRepository.findActiveManufacturers(
    search,
    page,
    limit
  );
}

// GET ONE
export async function getManufacturerById(id: string) {
  return manufacturerRepository.findManufacturerById(id);
}

// UPDATE
export async function editManufacturer(
  id: string,
  input: UpdateManufacturerInput
) {
  try {
    return await manufacturerRepository.updateManufacturer(id, input);
  } catch (error) {
    handleDatabaseError(error);
  }
}

// DEACTIVATE
export async function deactivateManufacturer(id: string) {
  return manufacturerRepository.deactivateManufacturer(id);
}

// ACTIVATE
export async function activateManufacturer(id: string) {
  return manufacturerRepository.activateManufacturer(id);
}

// SOFT DELETE
export async function deleteManufacturer(id: string) {
  return manufacturerRepository.softDeleteManufacturer(id);
}

// GET DELETED LIST
export async function getDeletedManufacturers() {
  return manufacturerRepository.findDeletedManufacturers();
}

// RESTORE
export async function restoreManufacturer(id: string) {
  try {
    return await manufacturerRepository.restoreManufacturer(id);
  } catch (error) {
    handleDatabaseError(error);
  }
}
