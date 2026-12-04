
import { auth } from "../config/auth.js";
import { pool } from "../config/database.js";

import { withTransaction } from "../utils/with-transaction.js";
import { encryptPersonalData } from "../utils/encryption.js";

import { insertAuditLog } from "../repositories/audit-write.repository.js";

import type {
  PharmacyRegistrationInput,
} from "../validators/pharmacy-registration.validator.js";

// =====================================================
// PHARMACY REGISTRATION ERROR
// =====================================================

export class PharmacyRegistrationError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = "PharmacyRegistrationError";
  }
}

// =====================================================
// REGISTER PHARMACY
// =====================================================

export async function registerPharmacy(
  data: PharmacyRegistrationInput,
) {
  const lockClient = await pool.connect();

  let lockAcquired = false;
  let createdUserId: string | null = null;

  try {
    // =================================================
    // 1. PREVENT SIMULTANEOUS INITIAL REGISTRATIONS
    // =================================================

    await lockClient.query(
      `SELECT pg_advisory_lock(
        hashtextextended($1, 0)
      )`,
      ["pms:initial-pharmacy-registration"],
    );

    lockAcquired = true;

    // =================================================
    // 2. CHECK WHETHER PHARMACY ALREADY EXISTS
    // =================================================

    const existingPharmacy = await lockClient.query(
      `SELECT id
       FROM pharmacies
       LIMIT 1`,
    );

    if (existingPharmacy.rows.length > 0) {
      throw new PharmacyRegistrationError(
        "This pharmacy installation has already been registered.",
        409,
      );
    }

    // =================================================
    // 3. CHECK OWNER ROLE
    // =================================================

    const ownerRole = await lockClient.query(
      `SELECT id
       FROM roles
       WHERE code = 'OWNER'
         AND is_owner = TRUE
       LIMIT 1`,
    );

    if (ownerRole.rows.length === 0) {
      throw new Error(
        "OWNER role is missing. Check RBAC migration.",
      );
    }

    const ownerRoleId: string = ownerRole.rows[0].id;

    // =================================================
    // 4. CREATE OWNER ACCOUNT THROUGH BETTER AUTH
    // =================================================

    const authResult = await auth.api.signUpEmail({
      body: {
        name: data.owner.name,
        email: data.owner.email,
        password: data.owner.password,
      },
    });

    const ownerUserId = authResult.user.id;

    createdUserId = ownerUserId;

    // =================================================
    // 5. ENCRYPT SENSITIVE OWNER INFORMATION
    // =================================================

    const encryptedNationalId = encryptPersonalData(
      data.owner.nationalId,
    );

    const encryptedTin = data.owner.tin
      ? encryptPersonalData(data.owner.tin)
      : null;

    // =================================================
    // 6. CREATE PHARMACY BUSINESS RECORDS
    // =================================================

    const result = await withTransaction(async (client) => {
      // -----------------------------------------------
      // 6A. CREATE OWNER PROFILE
      // -----------------------------------------------

      await client.query(
        `INSERT INTO pharmacy_owner_profiles (
          user_id,
          mobile_number,
          residential_address,
          national_id_encrypted,
          tin_encrypted
        )
        VALUES ($1, $2, $3, $4, $5)`,
        [
          ownerUserId,
          data.owner.mobileNumber,
          data.owner.residentialAddress,
          encryptedNationalId,
          encryptedTin,
        ],
      );

      // -----------------------------------------------
      // 6B. CREATE PHARMACY PROFILE
      // -----------------------------------------------

      const pharmacyResult = await client.query(
        `INSERT INTO pharmacies (
          owner_user_id,
          pharmacy_name,
          legal_business_name,
          business_entity_type,
          outlet_type,
          business_phone,
          alternate_phone,
          business_email,
          website,
          address_line_1,
          address_line_2,
          locality,
          post_office,
          postal_code,
          upazila,
          district,
          division,
          trade_license_number,
          trade_license_issuing_authority,
          trade_license_issue_date,
          trade_license_expiry_date,
          drug_license_number,
          drug_license_issue_date,
          drug_license_expiry_date,
          drug_license_issuing_office,
          accreditation_status,
          accreditation_certificate_number,
          accreditation_valid_until,
          premises_ownership_type,
          premises_lease_expiry_date,
          premises_area_sqft,
          has_air_conditioning,
          has_pharmacy_grade_refrigerator,
          has_temperature_monitoring,
          has_medicine_shelving,
          has_counselling_area
        )
        VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9,
          $10, $11, $12, $13, $14,
          $15, $16, $17,
          $18, $19, $20, $21,
          $22, $23, $24, $25,
          $26, $27, $28,
          $29, $30, $31,
          $32, $33, $34, $35, $36
        )
        RETURNING id, pharmacy_name, registration_status`,
        [
          ownerUserId,
          data.pharmacy.pharmacyName,
          data.pharmacy.legalBusinessName ?? null,
          data.pharmacy.businessEntityType,
          data.pharmacy.outletType,
          data.pharmacy.businessPhone,
          data.pharmacy.alternatePhone ?? null,
          data.pharmacy.businessEmail ?? null,
          data.pharmacy.website ?? null,
          data.pharmacy.addressLine1,
          data.pharmacy.addressLine2 ?? null,
          data.pharmacy.locality ?? null,
          data.pharmacy.postOffice ?? null,
          data.pharmacy.postalCode ?? null,
          data.pharmacy.upazila,
          data.pharmacy.district,
          data.pharmacy.division,
          data.pharmacy.tradeLicenseNumber ?? null,
          data.pharmacy.tradeLicenseIssuingAuthority ?? null,
          data.pharmacy.tradeLicenseIssueDate ?? null,
          data.pharmacy.tradeLicenseExpiryDate ?? null,
          data.pharmacy.drugLicenseNumber ?? null,
          data.pharmacy.drugLicenseIssueDate ?? null,
          data.pharmacy.drugLicenseExpiryDate ?? null,
          data.pharmacy.drugLicenseIssuingOffice ?? null,
          data.pharmacy.accreditationStatus,
          data.pharmacy.accreditationCertificateNumber ?? null,
          data.pharmacy.accreditationValidUntil ?? null,
          data.pharmacy.premisesOwnershipType,
          data.pharmacy.premisesLeaseExpiryDate ?? null,
          data.pharmacy.premisesAreaSqft ?? null,
          data.pharmacy.hasAirConditioning ?? null,
          data.pharmacy.hasPharmacyGradeRefrigerator ?? null,
          data.pharmacy.hasTemperatureMonitoring ?? null,
          data.pharmacy.hasMedicineShelving ?? null,
          data.pharmacy.hasCounsellingArea ?? null,
        ],
      );

      const pharmacy = pharmacyResult.rows[0];

      if (!pharmacy) {
        throw new Error("Failed to create pharmacy profile.");
      }

      // -----------------------------------------------
      // 6C. REGISTER PHARMACIST-IN-CHARGE
      // -----------------------------------------------

      const pharmacistResult = await client.query(
        `INSERT INTO pharmacy_professionals (
          pharmacy_id,
          full_name,
          professional_role,
          pcb_registration_number,
          pcb_registration_grade,
          registration_valid_from,
          registration_valid_until,
          mobile_number,
          email,
          is_pharmacist_in_charge
        )
        VALUES (
          $1, $2, 'PHARMACIST',
          $3, $4, $5, $6, $7, $8, TRUE
        )
        RETURNING id`,
        [
          pharmacy.id,
          data.pharmacistInCharge.fullName,
          data.pharmacistInCharge.pcbRegistrationNumber,
          data.pharmacistInCharge.pcbRegistrationGrade,
          data.pharmacistInCharge.registrationValidFrom ?? null,
          data.pharmacistInCharge.registrationValidUntil ?? null,
          data.pharmacistInCharge.mobileNumber ?? null,
          data.pharmacistInCharge.email ?? null,
        ],
      );

      const pharmacist = pharmacistResult.rows[0];

      if (!pharmacist) {
        throw new Error(
          "Failed to register Pharmacist-in-Charge.",
        );
      }

      // -----------------------------------------------
      // 6D. ASSIGN OWNER ROLE
      // -----------------------------------------------

      await client.query(
        `INSERT INTO user_roles (
          user_id,
          role_id,
          assigned_by
        )
        VALUES ($1, $2, $1)`,
        [
          ownerUserId,
          ownerRoleId,
        ],
      );

      // =================================================
      // 7. AUDIT LOGGING
      // =================================================

      // -----------------------------------------------
      // 7A. AUDIT PHARMACY REGISTRATION
      // -----------------------------------------------

      await insertAuditLog(client, {
        tableName: "pharmacies",
        recordId: pharmacy.id,
        action: "CREATE",

        newValues: {
          pharmacy_id: pharmacy.id,
          pharmacy_name: pharmacy.pharmacy_name,
          registration_status: pharmacy.registration_status,
          outlet_type: data.pharmacy.outletType,
          business_entity_type: data.pharmacy.businessEntityType,
          owner_user_id: ownerUserId,

          owner_profile_created: true,

          pharmacist_in_charge_id: pharmacist.id,
        },

        performedBy: ownerUserId,
        performedRole: "OWNER",
      });

      // -----------------------------------------------
      // 7B. AUDIT PHARMACIST-IN-CHARGE REGISTRATION
      // -----------------------------------------------

      await insertAuditLog(client, {
        tableName: "pharmacy_professionals",
        recordId: pharmacist.id,
        action: "CREATE",

        newValues: {
          id: pharmacist.id,
          pharmacy_id: pharmacy.id,
          full_name: data.pharmacistInCharge.fullName,
          professional_role: "PHARMACIST",
          pcb_registration_number:
            data.pharmacistInCharge.pcbRegistrationNumber,
          pcb_registration_grade:
            data.pharmacistInCharge.pcbRegistrationGrade,
          is_pharmacist_in_charge: true,
        },

        performedBy: ownerUserId,
        performedRole: "OWNER",
      });

      // -----------------------------------------------
      // 7C. AUDIT OWNER ROLE ASSIGNMENT
      // -----------------------------------------------

      await insertAuditLog(client, {
        tableName: "user_roles",
        recordId: ownerRoleId,
        action: "CREATE",

        newValues: {
          user_id: ownerUserId,
          role_id: ownerRoleId,
          role_code: "OWNER",
          assigned_by: ownerUserId,
        },

        performedBy: ownerUserId,
        performedRole: "OWNER",
      });

      // -----------------------------------------------
      // 8. RETURN TRANSACTION RESULT
      // -----------------------------------------------

      return {
        pharmacyId: pharmacy.id,
        pharmacyName: pharmacy.pharmacy_name,
        registrationStatus: pharmacy.registration_status,
      };
    });

    // =================================================
    // 9. RETURN REGISTRATION RESULT
    // =================================================

    return {
      success: true,
      message: "Pharmacy registered successfully.",

      owner: {
        id: ownerUserId,
        name: authResult.user.name,
        email: authResult.user.email,
      },

      pharmacy: result,
    };

  } catch (error) {
    // =================================================
    // 10. COMPENSATING CLEANUP
    // =================================================

    if (createdUserId) {
      try {
        await pool.query(
          `DELETE FROM "user"
           WHERE id = $1`,
          [createdUserId],
        );
      } catch (cleanupError) {
        console.error(
          "CRITICAL: Failed to clean up incomplete Owner account:",
          cleanupError,
        );
      }
    }

    if (error instanceof PharmacyRegistrationError) {
      throw error;
    }

    console.error(
      "Pharmacy registration failed:",
      error,
    );

    throw new PharmacyRegistrationError(
      "Pharmacy registration failed. Please try again.",
      500,
    );

  } finally {
    // =================================================
    // 11. RELEASE ADVISORY LOCK
    // =================================================

    if (lockAcquired) {
      try {
        await lockClient.query(
          `SELECT pg_advisory_unlock(
            hashtextextended($1, 0)
          )`,
          ["pms:initial-pharmacy-registration"],
        );
      } catch (unlockError) {
        console.error(
          "Failed to release pharmacy registration lock:",
          unlockError,
        );
      }
    }

    lockClient.release();
  }
}
