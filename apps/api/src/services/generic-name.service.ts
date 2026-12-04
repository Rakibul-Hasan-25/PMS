
import { findActiveGenericNames } from "../repositories/generic-name.repository.js";
import { createGenericName as createGenericNameRecord } from "../repositories/generic-name.repository.js";
import {
    updateGenericName as updateGenericNameRecord,
  } from "../repositories/generic-name.repository.js";
  import {
    deactivateGenericName as deactivateGenericNameRecord,
  } from "../repositories/generic-name.repository.js";
  import {
    activateGenericName as activateGenericNameRecord,
  } from "../repositories/generic-name.repository.js";
  import {
    softDeleteGenericName as softDeleteGenericNameRecord,
  } from "../repositories/generic-name.repository.js";
  import {
    restoreGenericName as restoreGenericNameRecord,
  } from "../repositories/generic-name.repository.js";
  import {
    findDeletedGenericNames,
  } from "../repositories/generic-name.repository.js";
  export async function getActiveGenericNames(
    search: string,
    page: number,
    limit: number
  ) {
    return await findActiveGenericNames(search, page, limit);
  }
export async function addGenericName(name: string) {
  try {
    return await createGenericNameRecord(name);
  } catch (error) {
    const dbError = error as { code?: string };

    if (dbError.code === "23505") {
      throw new Error("GENERIC_NAME_ALREADY_EXISTS");
    }

    throw error;
  }
}
export async function editGenericName(
    id: string,
    name: string
  ) {
    try {
      return await updateGenericNameRecord(id, name);
    } catch (error) {
      const dbError = error as { code?: string };
  
      if (dbError.code === "23505") {
        throw new Error("GENERIC_NAME_ALREADY_EXISTS");
      }
  
      throw error;
    }
  }
  export async function deactivateGenericName(id: string) {
    return await deactivateGenericNameRecord(id);
  }
  export async function activateGenericName(id: string) {
    return await activateGenericNameRecord(id);
  }
  export async function deleteGenericName(id: string) {
    return await softDeleteGenericNameRecord(id);
  }
  export async function restoreGenericName(id: string) {
    try {
      return await restoreGenericNameRecord(id);
    } catch (error) {
      const dbError = error as { code?: string };
  
      if (dbError.code === "23505") {
        throw new Error("GENERIC_NAME_ALREADY_EXISTS");
      }
  
      throw error;
    }
  }
  export async function getDeletedGenericNames() {
    return await findDeletedGenericNames();
  }