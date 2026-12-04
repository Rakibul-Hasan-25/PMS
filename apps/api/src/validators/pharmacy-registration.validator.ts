
import { z } from "zod";

// =====================================================
// OWNER INFORMATION
// =====================================================

const ownerSchema = z.object({
  name: z.string().trim().min(2).max(150),

  email: z.string().trim().email().max(255),

  password: z.string().min(10).max(128),

  mobileNumber: z.string().trim().min(7).max(20),

  residentialAddress: z.string().trim().min(5).max(1000),

  // These are sensitive identifiers.
  // They will be encrypted before database storage.
  nationalId: z.string().trim().min(5).max(30),

  tin: z.string().trim().min(5).max(30).optional(),
});

// =====================================================
// PHARMACY INFORMATION
// =====================================================

const pharmacySchema = z.object({
  pharmacyName: z.string().trim().min(2).max(200),

  legalBusinessName: z.string().trim().max(250).optional(),

  businessEntityType: z.enum([
    "SOLE_PROPRIETORSHIP",
    "PARTNERSHIP",
    "PRIVATE_LIMITED_COMPANY",
    "PUBLIC_LIMITED_COMPANY",
    "OTHER",
  ]),

  outletType: z.enum([
    "RETAIL_PHARMACY",
    "MODEL_PHARMACY",
    "MODEL_MEDICINE_SHOP",
    "OTHER",
  ]),

  businessPhone: z.string().trim().min(7).max(20),

  alternatePhone: z.string().trim().max(20).optional(),

  businessEmail: z.string().trim().email().max(255).optional(),

  website: z.string().trim().url().max(500).optional(),

  // Address
  addressLine1: z.string().trim().min(3).max(500),

  addressLine2: z.string().trim().max(500).optional(),

  locality: z.string().trim().max(150).optional(),

  postOffice: z.string().trim().max(150).optional(),

  postalCode: z.string().trim().max(20).optional(),

  upazila: z.string().trim().min(2).max(150),

  district: z.string().trim().min(2).max(150),

  division: z.string().trim().min(2).max(150),

  // Trade licence
  tradeLicenseNumber: z.string().trim().max(100).optional(),

  tradeLicenseIssuingAuthority:
    z.string().trim().max(200).optional(),

  tradeLicenseIssueDate: z.iso.date().optional(),

  tradeLicenseExpiryDate: z.iso.date().optional(),

  // DGDA drug licence
  drugLicenseNumber: z.string().trim().max(100).optional(),

  drugLicenseIssueDate: z.iso.date().optional(),

  drugLicenseExpiryDate: z.iso.date().optional(),

  drugLicenseIssuingOffice:
    z.string().trim().max(200).optional(),

  // Accreditation
  accreditationStatus: z.enum([
    "NOT_APPLIED",
    "APPLIED",
    "ACCREDITED",
    "EXPIRED",
    "NOT_APPLICABLE",
  ]).default("NOT_APPLIED"),

  accreditationCertificateNumber:
    z.string().trim().max(100).optional(),

  accreditationValidUntil: z.iso.date().optional(),

  // Premises
  premisesOwnershipType: z.enum([
    "OWNED",
    "RENTED",
    "LEASED",
    "OTHER",
  ]),

  premisesLeaseExpiryDate: z.iso.date().optional(),

  premisesAreaSqft: z.number().positive().max(100000).optional(),

  // Facilities
  hasAirConditioning: z.boolean().optional(),

  hasPharmacyGradeRefrigerator: z.boolean().optional(),

  hasTemperatureMonitoring: z.boolean().optional(),

  hasMedicineShelving: z.boolean().optional(),

  hasCounsellingArea: z.boolean().optional(),
});

// =====================================================
// PHARMACIST-IN-CHARGE INFORMATION
// =====================================================

const pharmacistSchema = z.object({
  fullName: z.string().trim().min(2).max(200),

  pcbRegistrationNumber: z.string().trim().min(2).max(100),

  pcbRegistrationGrade: z.enum(["A", "B", "C"]),

  registrationValidFrom: z.iso.date().optional(),

  registrationValidUntil: z.iso.date().optional(),

  mobileNumber: z.string().trim().min(7).max(20).optional(),

  email: z.string().trim().email().max(255).optional(),
});

// =====================================================
// COMPLETE REGISTRATION
// =====================================================

export const pharmacyRegistrationSchema = z.object({
  owner: ownerSchema,

  pharmacy: pharmacySchema,

  pharmacistInCharge: pharmacistSchema,
});

export type PharmacyRegistrationInput =
  z.infer<typeof pharmacyRegistrationSchema>;
