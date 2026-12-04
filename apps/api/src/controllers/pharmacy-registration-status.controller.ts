import type { Request, Response } from "express";

import {
  findPharmacyRegistrationStatus,
} from "../repositories/pharmacy-registration.repository.js";

export async function getPharmacyRegistrationStatus(
  _req: Request,
  res: Response,
): Promise<void> {
  try {
    const pharmacy = await findPharmacyRegistrationStatus();

    if (!pharmacy) {
      res.status(200).json({
        success: true,
        registrationStatus: "NOT_REGISTERED",
        registered: false,
      });
      return;
    }

    res.status(200).json({
      success: true,
      registrationStatus: "REGISTERED",
      registered: true,
    });
  } catch (error) {
    console.error("Failed to check pharmacy registration:", error);

    res.status(503).json({
      success: false,
      registrationStatus: "UNAVAILABLE",
      message: "Unable to check pharmacy registration status.",
    });
  }
}