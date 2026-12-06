import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { requirePermission } from "../middleware/require-permission.js";
import { approveStockCountController, cancelStockCountController, createStockCountController, getStockCountController, listStockCountsController, postStockCountController, rejectStockCountController, startStockCountController, submitStockCountController, updateStockCountItemController } from "../controllers/stock-count.controller.js";

const router = Router();
router.use(authenticate);
router.get("/", requirePermission("inventory.view"), listStockCountsController);
router.post("/", requirePermission("inventory.count.manage"), createStockCountController);
router.get("/:id", requirePermission("inventory.view"), getStockCountController);
router.patch("/:id/items/:itemId", requirePermission("inventory.count.manage"), updateStockCountItemController);
router.post("/:id/start", requirePermission("inventory.count.manage"), startStockCountController);
router.post("/:id/submit", requirePermission("inventory.count.manage"), submitStockCountController);
router.post("/:id/cancel", requirePermission("inventory.count.manage"), cancelStockCountController);
router.post("/:id/approve", requirePermission("inventory.count.approve"), approveStockCountController);
router.post("/:id/reject", requirePermission("inventory.count.approve"), rejectStockCountController);
router.post("/:id/post", requirePermission("inventory.count.approve"), postStockCountController);
export default router;
