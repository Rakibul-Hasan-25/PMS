import { pool } from "../config/database.js";

export async function findPharmacyRegistrationStatus() {
  const result = await pool.query(
    `SELECT registration_status
     FROM pharmacies
     LIMIT 1`,
  );

  return result.rows[0] ?? null;
}