import {Router} from "express";
import {authenticate} from "../middleware/auth.middleware.js";
import {requirePermission} from "../middleware/require-permission.js";
import {createSerialReconciliation,listSerialReconciliations} from "../controllers/inventory-serial-reconciliation.controller.js";
const router=Router();
router.use(authenticate);
router.get("/",requirePermission("inventory.view"),listSerialReconciliations);
router.post("/",requirePermission("inventory.adjustment.approve"),createSerialReconciliation);
export default router;
