import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware.js";
import { requirePermission } from "../middleware/require-permission.js";
import { approveTransferController, cancelTransferController, completeTransferController, createTransferController, dispatchTransferController, getTransferController, listTransfersController, rejectTransferController, submitTransferController } from "../controllers/stock-transfer.controller.js";

const router = Router();
router.use(authenticate);
router.get("/", requirePermission("inventory.view"), listTransfersController);
router.post("/", requirePermission("inventory.transfer.manage"), createTransferController);
router.get("/:id", requirePermission("inventory.view"), getTransferController);
router.post("/:id/submit", requirePermission("inventory.transfer.manage"), submitTransferController);
router.post("/:id/cancel", requirePermission("inventory.transfer.manage"), cancelTransferController);
router.post("/:id/approve", requirePermission("inventory.transfer.approve"), approveTransferController);
router.post("/:id/reject", requirePermission("inventory.transfer.approve"), rejectTransferController);
router.post("/:id/dispatch", requirePermission("inventory.transfer.manage"), dispatchTransferController);
router.post("/:id/complete", requirePermission("inventory.transfer.approve"), completeTransferController);
export default router;
