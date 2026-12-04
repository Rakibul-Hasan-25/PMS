
import type { Request, Response } from "express";

import {
  registerPharmacy,
  PharmacyRegistrationError,
} from "../services/pharmacy-registration.service.js";

import {
  pharmacyRegistrationSchema,
} from "../validators/pharmacy-registration.validator.js";

export async function registerPharmacyController(
  req: Request,
  res: Response,
): Promise<void> {
  // Validate the incoming registration data.
  const validation = pharmacyRegistrationSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Please correct the registration information.",
      errors: validation.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  try {
    const result = await registerPharmacy(validation.data);

    res.status(201).json(result);
  } catch (error) {
    if (error instanceof PharmacyRegistrationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    console.error("Pharmacy registration controller error:", error);

    res.status(500).json({
      success: false,
      message: "An unexpected error occurred during registration.",
    });
  }
}
