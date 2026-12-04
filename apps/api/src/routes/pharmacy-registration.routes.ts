
import { Router } from "express";

import {
  registerPharmacyController,
} from "../controllers/pharmacy-registration.controller.js";

import {
  getPharmacyRegistrationStatus,
} from "../controllers/pharmacy-registration-status.controller.js";

const router = Router();

router.get(
  "/status",
  getPharmacyRegistrationStatus,
);

router.post(
  "/pharmacy",
  registerPharmacyController,
);

export default router;
