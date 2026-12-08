
import express from "express";
import cors from "cors";

import { toNodeHandler } from "better-auth/node";
import { auth } from "./config/auth.js";

// Existing API routes
import genericNameRoutes from "./routes/generic-name.routes.js";
import medicineStrengthRoutes from "./routes/medicine-strength.routes.js";
import dosageFormRoutes from "./routes/dosage-form.routes.js";
import manufacturerRoutes from "./routes/manufacturer.routes.js";
import medicineCategoryRoutes from "./routes/medicine-category.routes.js";
import medicineRoutes from "./routes/medicine.routes.js";
import auditLogRoutes from "./routes/audit-log.routes.js";
import authRoutes from "./routes/auth.routes.js";
import rbacRoutes from "./routes/rbac.routes.js";
import pharmacyRegistrationRoutes from "./routes/pharmacy-registration.routes.js";
import invitationRoutes from "./routes/invitation.routes.js";
import userManagementRoutes from "./routes/user-management.routes.js";
import departmentRoutes from "./routes/department.routes.js";
import productCategoryRoutes from "./routes/product-category.routes.js";
import brandRoutes from "./routes/brand.routes.js";
import productAttributeDefinitionRoutes from "./routes/product-attribute-definition.routes.js";
import productVariantAttributeValueRoutes from "./routes/product-variant-attribute-value.routes.js";
import unitRoutes from "./routes/unit.routes.js";
import productVariantUnitRoutes from "./routes/product-variant-unit.routes.js";
import productBarcodeRoutes from "./routes/product-barcode.routes.js";
import productRoutes from "./routes/product.routes.js";
import productCombinedUpdateRoutes from "./routes/product-combined-update.routes.js";
import inventoryRoutes from "./routes/inventory.routes.js";
import inventoryReportRoutes from "./routes/inventory-report.routes.js";
import inventorySerialReconciliationRoutes from "./routes/inventory-serial-reconciliation.routes.js";
import inventorySerialCountRoutes from "./routes/inventory-serial-count.routes.js";
import purchaseRoutes from "./routes/purchase.routes.js";
import supplierRoutes from "./routes/supplier.routes.js";
import inventoryAdjustmentRoutes from "./routes/inventory-adjustment.routes.js";
import stockTransferRoutes from "./routes/stock-transfer.routes.js";
import stockCountRoutes from "./routes/stock-count.routes.js";
import inventoryReorderRoutes from "./routes/inventory-reorder.routes.js";
import salesRoutes from "./routes/sales.routes.js";
const app = express();

// --------------------------------------------------
// CORS CONFIGURATION
// --------------------------------------------------

const frontendOrigin =
  process.env.CLIENT_ORIGIN ?? "http://localhost:3000";

app.use(
  cors({
    origin: frontendOrigin,
    credentials: true,
    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
    ],
  })
);

// --------------------------------------------------
// PUBLIC SIGN-UP PROTECTION
// --------------------------------------------------

/*
 * Public registration is not permitted.
 * The initial Owner and staff accounts will be
 * created through protected backend operations.
 *
 * Internal server-side Better Auth API calls are
 * separate from this HTTP route.
 */

app.post("/api/auth/sign-up/email", (_req, res) => {
  res.status(403).json({
    success: false,
    message:
      "Public registration is disabled. Contact your pharmacy owner.",
  });
});

// --------------------------------------------------
// BETTER AUTH ROUTES
// --------------------------------------------------

app.all("/api/auth/*splat", toNodeHandler(auth));

// --------------------------------------------------
// EXPRESS BODY PARSER
// --------------------------------------------------

app.use(express.json());

// --------------------------------------------------
// HEALTH CHECK
// --------------------------------------------------

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Pharmacy Management System API is running",
  });
});

// --------------------------------------------------
// MEDICINE MASTER LIST ROUTES
// --------------------------------------------------

app.use("/api/generic-names", genericNameRoutes);

app.use("/api/medicine-strengths", medicineStrengthRoutes);

app.use("/api/dosage-forms", dosageFormRoutes);

app.use("/api/manufacturers", manufacturerRoutes);

app.use("/api/medicine-categories", medicineCategoryRoutes);

// --------------------------------------------------
// MEDICINE ROUTES
// --------------------------------------------------

app.use("/api/medicines", medicineRoutes);
app.use("/api/sales", salesRoutes);

// --------------------------------------------------
// AUDIT LOG ROUTES
// --------------------------------------------------

app.use("/api/audit-logs", auditLogRoutes);


// Authentication identity route
app.use("/api", authRoutes);

app.use("/api/rbac", rbacRoutes);
app.use("/api/registration", pharmacyRegistrationRoutes);
app.use("/api/invitations", invitationRoutes);
app.use("/api/users", userManagementRoutes);
app.use("/api/departments", departmentRoutes);
app.use("/api/product-categories", productCategoryRoutes);
app.use("/api/brands", brandRoutes);
app.use(
  "/api/product-attributes",
  productAttributeDefinitionRoutes
);
app.use(
  "/api/product-variant-attributes",
  productVariantAttributeValueRoutes
);
app.use("/api/units", unitRoutes);
app.use("/api/product-variant-units", productVariantUnitRoutes);
app.use("/api/product-barcodes", productBarcodeRoutes);
app.use("/api/products", productCombinedUpdateRoutes);
app.use("/api/products", productRoutes);
app.use("/api/purchases", purchaseRoutes);
app.use("/api/suppliers", supplierRoutes);
app.use("/api/inventory/adjustments", inventoryAdjustmentRoutes);
app.use("/api/inventory/transfers", stockTransferRoutes);
app.use("/api/inventory/counts", stockCountRoutes);
app.use("/api/inventory/reorder-levels", inventoryReorderRoutes);
app.use("/api/inventory/reports", inventoryReportRoutes);
app.use("/api/inventory/serial-reconciliations", inventorySerialReconciliationRoutes);
app.use("/api/inventory/serial-counts", inventorySerialCountRoutes);
app.use("/api/inventory", inventoryRoutes);
export default app;
