import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { requirePermission } from "../middleware/require-permission.js";
import { deleteReorderLevel,listReorderLevels,putReorderLevel } from "../controllers/inventory-reorder.controller.js";

const router=Router();
router.use(authenticate);
router.get("/",requirePermission("inventory.view"),listReorderLevels);
router.put("/:productVariantId/:locationId",requirePermission("inventory.location.manage"),putReorderLevel);
router.delete("/:productVariantId/:locationId",requirePermission("inventory.location.manage"),deleteReorderLevel);
export default router;
