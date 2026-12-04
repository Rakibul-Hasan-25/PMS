
import { z } from "zod";

const optionalString = (max: number) =>
  z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().trim().max(max).optional(),
  );

const optionalEmail = z.preprocess(
  (value) => value === "" ? undefined : value,
  z.string().trim().email().max(255).optional(),
);

const optionalUrl = z.preprocess(
  (value) => value === "" ? undefined : value,
  z.string().trim().url().max(500).optional(),
);

const dateSchema = z.string().regex(
  /^\d{4}-\d{2}-\d{2}$/,
  "Enter a valid date in YYYY-MM-DD format.",
);

const optionalDate = z.preprocess(
  (value) => value === "" ? undefined : value,
  dateSchema.optional(),
);

const optionalNumber = z.preprocess(
  (value) => value === "" || value === undefined
    ? undefined
    : Number(value),
  z.number().positive().max(100000).optional(),
);

export const pharmacyRegistrationSchema = z.object({
  owner: z.object({
    name: z.string().trim().min(2).max(150),
    email: z.string().trim().email().max(255),
    password: z.string().min(10).max(128),
    mobileNumber: z.string().trim().min(7).max(20),
    residentialAddress: z.string().trim().min(5).max(1000),
    nationalId: z.string().trim().min(5).max(30),
    tin: optionalString(30),
  }),

  pharmacy: z.object({
    pharmacyName: z.string().trim().min(2).max(200),
    legalBusinessName: optionalString(250),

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
    alternatePhone: optionalString(20),
    businessEmail: optionalEmail,
    website: optionalUrl,

    addressLine1: z.string().trim().min(3).max(500),
    addressLine2: optionalString(500),
    locality: optionalString(150),
    postOffice: optionalString(150),
    postalCode: optionalString(20),

    upazila: z.string().trim().min(2).max(150),
    district: z.string().trim().min(2).max(150),
    division: z.string().trim().min(2).max(150),

    tradeLicenseNumber: optionalString(100),
    tradeLicenseIssuingAuthority: optionalString(200),
    tradeLicenseIssueDate: optionalDate,
    tradeLicenseExpiryDate: optionalDate,

    drugLicenseNumber: optionalString(100),
    drugLicenseIssueDate: optionalDate,
    drugLicenseExpiryDate: optionalDate,
    drugLicenseIssuingOffice: optionalString(200),

    accreditationStatus: z.enum([
      "NOT_APPLIED",
      "APPLIED",
      "ACCREDITED",
      "EXPIRED",
      "NOT_APPLICABLE",
    ]),

    accreditationCertificateNumber: optionalString(100),
    accreditationValidUntil: optionalDate,

    premisesOwnershipType: z.enum([
      "OWNED",
      "RENTED",
      "LEASED",
      "OTHER",
    ]),

    premisesLeaseExpiryDate: optionalDate,
    premisesAreaSqft: optionalNumber,

    hasAirConditioning: z.boolean().optional(),
    hasPharmacyGradeRefrigerator: z.boolean().optional(),
    hasTemperatureMonitoring: z.boolean().optional(),
    hasMedicineShelving: z.boolean().optional(),
    hasCounsellingArea: z.boolean().optional(),
  }),

  pharmacistInCharge: z.object({
    fullName: z.string().trim().min(2).max(200),
    pcbRegistrationNumber: z.string().trim().min(2).max(100),

    pcbRegistrationGrade: z.enum(["A", "B", "C"]),

    registrationValidFrom: optionalDate,
    registrationValidUntil: optionalDate,

    mobileNumber: optionalString(20),
    email: optionalEmail,
  }),
});

export type PharmacyRegistrationValues = z.infer<
  typeof pharmacyRegistrationSchema
>;
