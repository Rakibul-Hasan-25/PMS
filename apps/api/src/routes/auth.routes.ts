
import { Router } from "express";
import { getCurrentUser } from "../controllers/auth.controller.js";

const router = Router();

// Get the currently authenticated user.
router.get("/me", getCurrentUser);

export default router;
