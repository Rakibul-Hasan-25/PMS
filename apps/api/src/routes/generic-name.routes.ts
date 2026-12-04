
import { Router } from "express";

import {
    getGenericNames,
    createGenericName,
    updateGenericName,
    deactivateGenericName,
    activateGenericName,
    deleteGenericName,
    restoreGenericName,
    getDeletedGenericNamesController,
  } from "../controllers/generic-name.controller.js";
const router = Router();

router.get("/", getGenericNames);
router.post("/", createGenericName);
router.patch("/:id", updateGenericName);
router.patch("/:id/deactivate", deactivateGenericName);
router.patch("/:id/activate", activateGenericName);
router.delete("/:id", deleteGenericName);
router.patch("/:id/restore", restoreGenericName);
router.get("/deleted", getDeletedGenericNamesController);
export default router;
