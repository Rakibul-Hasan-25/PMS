"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowDownUp,
  Boxes,
  ClipboardList,
  Clock3,
  Database,
  FileClock,
  FileText,
  LoaderCircle,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Truck,
  Warehouse,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InventoryCreateForm } from "@/components/inventory/inventory-create-form";
import { InventoryFilters } from "@/components/inventory/inventory-filters";
import { WorkflowDialog } from "@/components/inventory/workflow-dialog";
import { getApiErrorMessage } from "@/lib/api/handle-api-error";
import {
  inventoryGet,
  inventoryMutate,
  inventoryPaths,
  type InventoryRow,
} from "@/lib/inventory/api";

type Action = {
  label: string;
  suffix: string;
  method?: "POST" | "PUT" | "PATCH" | "DELETE" | "GET";
  pathFor?: (row: InventoryRow) => string;
};
type Section = {
  id: string;
  label: string;
  icon: typeof Boxes;
  path: string;
  description: string;
  createLabel?: string;
  searchable?: boolean;
  columns: string[];
  actions?: (row: InventoryRow) => Action[];
};

function workflow(
  row: InventoryRow,
  section: string,
  names: string[],
): Action[] {
  const status = String(row.status ?? "").toUpperCase();
  return names
    .filter((name) => {
      if (name === "start")
        return section === "counts" || section === "serial-counts"
          ? ["DRAFT", "IN_PROGRESS", "REJECTED", "APPROVED"].includes(status)
          : status === "DRAFT";
      if (name === "submit")
        return section === "counts" || section === "serial-counts"
          ? status === "IN_PROGRESS"
          : status === "DRAFT";
      if (name === "approve" || name === "reject")
        return ["PENDING_APPROVAL", "SUBMITTED"].includes(status);
      if (name === "cancel")
        return section === "transfers"
          ? ["DRAFT", "PENDING_APPROVAL", "APPROVED", "IN_TRANSIT"].includes(
              status,
            )
          : section === "purchases"
            ? status === "DRAFT"
            : section === "counts" || section === "serial-counts"
              ? ["DRAFT", "IN_PROGRESS", "REJECTED"].includes(status)
            : [
                "DRAFT",
                "PENDING_APPROVAL",
                "IN_PROGRESS",
                "REJECTED",
                "APPROVED",
              ].includes(status);
      if (name === "dispatch") return status === "APPROVED";
      if (name === "complete") return status === "IN_TRANSIT";
      if (name === "post") return status === "APPROVED";
      if (name === "receive") return status === "DRAFT";
      if (name === "payments") return status === "RECEIVED";
      return false;
    })
    .map((name) => ({
      label:
        name === "post"
          ? "Post to stock"
          : name === "payments"
            ? "Record payment"
            : name[0].toUpperCase() + name.slice(1),
      suffix: `/${name}`,
      method: "POST" as const,
    }));
}
const details: Action = { label: "Details", suffix: "", method: "GET" };
const locationActions = (row: InventoryRow): Action[] => [
  { label: "Edit", suffix: "", method: "PATCH" },
  row.is_active
    ? { label: "Deactivate", suffix: "/deactivate", method: "PATCH" }
    : { label: "Activate", suffix: "/activate", method: "PATCH" },
  { label: "Archive", suffix: "", method: "DELETE" },
];
const sections: Section[] = [
  {
    id: "balances",
    label: "Stock on hand",
    icon: Boxes,
    path: inventoryPaths.balances,
    searchable: true,
    description: "Available stock by product, batch and location.",
    columns: [
      "variant_name",
      "sku_code",
      "location_name",
      "batch_number",
      "on_hand_quantity",
      "reserved_quantity",
      "available_quantity",
    ],
  },
  {
    id: "low-stock",
    label: "Low stock alerts",
    icon: AlertTriangle,
    path: inventoryPaths.lowStock,
    description:
      "Products at or below their reorder level. Expired stock is excluded from the reorder suggestion.",
    columns: [
      "variant_name",
      "sku_code",
      "location_name",
      "minimum_quantity",
      "unexpired_available_quantity",
      "target_quantity",
      "suggested_quantity",
    ],
  },
  {
    id: "expiry",
    label: "Expiry alerts",
    icon: Clock3,
    path: inventoryPaths.expiry,
    description: "Expired stock and batches approaching expiry.",
    columns: [
      "variant_name",
      "location_name",
      "batch_number",
      "expiry_date",
      "on_hand_quantity",
      "alert_status",
      "days_until_expiry",
    ],
  },
  {
    id: "locations",
    label: "Locations",
    icon: MapPin,
    path: inventoryPaths.locations,
    searchable: true,
    createLabel: "Add location",
    description: "Manage storerooms, shelves, counters and cold storage.",
    columns: ["code", "name", "location_type", "is_active"],
    actions: locationActions,
  },
  {
    id: "archived-locations",
    label: "Archived locations",
    icon: Archive,
    path: inventoryPaths.locations + "/archived",
    description: "Review and restore archived locations.",
    columns: ["code", "name", "location_type", "deleted_at"],
    actions: () => [{ label: "Restore", suffix: "/restore", method: "PATCH" }],
  },
  {
    id: "batches",
    label: "Batches",
    icon: Package,
    path: inventoryPaths.batches,
    description: "Batch numbers, expiry dates and quantities.",
    columns: [
      "variant_name",
      "sku_code",
      "batch_number",
      "manufacture_date",
      "expiry_date",
      "on_hand_quantity",
    ],
  },
  {
    id: "serials",
    label: "Serial numbers",
    icon: Database,
    path: inventoryPaths.serials,
    searchable: true,
    description: "Find serialized stock by status and location.",
    columns: [
      "variant_name",
      "sku_code",
      "serial_number",
      "serial_status",
      "location_name",
    ],
  },
  {
    id: "movements",
    label: "Movements",
    icon: Activity,
    path: inventoryPaths.movements,
    description: "Immutable stock movement history.",
    columns: [
      "variant_name",
      "sku_code",
      "location_name",
      "batch_number",
      "movement_type",
      "quantity_delta",
      "moved_at",
    ],
  },
  {
    id: "opening",
    label: "Opening stock",
    icon: Archive,
    path: inventoryPaths.openingStock,
    createLabel: "Record opening stock",
    description: "Record initial quantities, batches and serial numbers.",
    columns: [],
  },
  {
    id: "adjustments",
    label: "Adjustments",
    icon: SlidersHorizontal,
    path: inventoryPaths.adjustments,
    createLabel: "New adjustment",
    description: "Request, approve and post stock corrections.",
    columns: ["adjustment_number", "adjustment_reason", "status", "created_at"],
    actions: (r) => [
      details,
      ...workflow(r, "adjustments", [
        "submit",
        "approve",
        "reject",
        "post",
        "cancel",
      ]),
    ],
  },
  {
    id: "transfers",
    label: "Transfers",
    icon: Truck,
    path: inventoryPaths.transfers,
    createLabel: "New transfer",
    description: "Move stock between locations with approval and receipt.",
    columns: ["transfer_number", "status", "reason", "created_at"],
    actions: (r) => [
      details,
      ...workflow(r, "transfers", [
        "submit",
        "approve",
        "reject",
        "dispatch",
        "complete",
        "cancel",
      ]),
    ],
  },
  {
    id: "counts",
    label: "Stock counts",
    icon: ClipboardList,
    path: inventoryPaths.counts,
    createLabel: "New stock count",
    description:
      "Count physical stock, review differences and post approved variances.",
    columns: ["count_number", "count_date", "status", "created_at"],
    actions: (r) => [
      details,
      ...workflow(r, "counts", [
        "start",
        "submit",
        "approve",
        "reject",
        "post",
        "cancel",
      ]),
    ],
  },
  {
    id: "serial-counts",
    label: "Serial counts",
    icon: ClipboardList,
    path: inventoryPaths.serialCounts,
    createLabel: "New serial count",
    description: "Count serial numbers individually and review missing items.",
    columns: ["count_number", "status", "created_at"],
    actions: (r) => [
      details,
      ...workflow(r, "serial-counts", [
        "start",
        "submit",
        "approve",
        "reject",
        "post",
        "cancel",
      ]),
    ],
  },
  {
    id: "serial-reconciliations",
    label: "Serial reconciliation",
    icon: FileClock,
    path: inventoryPaths.serialReconciliations,
    createLabel: "Reconcile serial",
    description: "Record lost, damaged or restored serials.",
    columns: [
      "serial_number",
      "product_name",
      "location_name",
      "action",
      "reason",
      "created_at",
    ],
  },
  {
    id: "reorder",
    label: "Reorder levels",
    icon: ArrowDownUp,
    path: inventoryPaths.reorder,
    searchable: true,
    createLabel: "Set reorder level",
    description:
      "Set minimum and target quantities in each variant’s base unit.",
    columns: [
      "variant_name",
      "sku_code",
      "location_name",
      "minimum_quantity",
      "target_quantity",
      "available_quantity",
    ],
    actions: () => [
      {
        label: "Remove level",
        suffix: "",
        method: "DELETE",
        pathFor: (r) =>
          `${inventoryPaths.reorder}/${r.product_variant_id}/${r.location_id}`,
      },
    ],
  },
  {
    id: "fefo",
    label: "FEFO report",
    icon: FileText,
    path: inventoryPaths.reports + "/fefo",
    description: "Find unexpired batches in earliest-expiry order.",
    columns: [
      "location_name",
      "batch_number",
      "expiry_date",
      "available_quantity",
    ],
  },
  {
    id: "movement-report",
    label: "Movement report",
    icon: FileText,
    path: inventoryPaths.reports + "/movements",
    description: "Review movements by product, location and time.",
    columns: [
      "product_name",
      "variant_name",
      "location_name",
      "movement_type",
      "quantity_delta",
      "moved_at",
    ],
  },
  {
    id: "valuation",
    label: "Cost coverage",
    icon: Database,
    path: inventoryPaths.reports + "/cost-coverage",
    description: "Review inventory cost coverage and unvalued quantities.",
    columns: [
      "product_name",
      "variant_name",
      "location_name",
      "batch_number",
      "on_hand_quantity",
      "valuation_status",
      "average_unit_cost",
      "inventory_value",
      "unvalued_quantity",
    ],
  },
  {
    id: "purchases",
    label: "Purchases / receiving",
    icon: Truck,
    path: inventoryPaths.purchases,
    searchable: true,
    createLabel: "Create purchase",
    description:
      "Record supplier purchases, receive stock and record payments.",
    columns: [
      "purchase_number",
      "supplier_invoice_number",
      "purchase_date",
      "status",
      "grand_total",
    ],
    actions: (r) => [
      details,
      ...workflow(r, "purchases", ["receive", "payments", "cancel"]),
    ],
  },
  {
    id: "suppliers",
    label: "Suppliers",
    icon: Warehouse,
    path: inventoryPaths.suppliers,
    searchable: true,
    createLabel: "Add supplier",
    description: "Manage suppliers and view their account history.",
    columns: ["name", "supplier_code", "phone", "email", "is_active"],
    actions: (r) => [
      details,
      { label: "Edit", suffix: "", method: "PUT" },
      r.is_active
        ? { label: "Deactivate", suffix: "/deactivate", method: "PATCH" }
        : { label: "Activate", suffix: "/activate", method: "PATCH" },
      { label: "Archive", suffix: "/archive", method: "PATCH" },
      { label: "Purchases", suffix: "/purchases", method: "GET" },
      { label: "Payments", suffix: "/payments", method: "GET" },
      { label: "Summary", suffix: "/summary", method: "GET" },
    ],
  },
  {
    id: "archived-suppliers",
    label: "Archived suppliers",
    icon: Archive,
    path: inventoryPaths.suppliers + "/archived",
    description: "Review and restore archived suppliers.",
    columns: ["name", "supplier_code", "phone", "deleted_at"],
    actions: () => [{ label: "Restore", suffix: "/restore", method: "PATCH" }],
  },
];

const labelize = (value: string) =>
  value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
function textValue(value: unknown, field?: string): string {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Active" : "Inactive";
  if (
    field &&
    (field.endsWith("_at") || field.endsWith("_date")) &&
    typeof value === "string"
  ) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toLocaleString();
  }
  return typeof value === "object" ? "—" : String(value).replaceAll("_", " ");
}
function rowTitle(row: InventoryRow) {
  return String(
    row.product_name ??
      row.name ??
      row.adjustment_number ??
      row.transfer_number ??
      row.purchase_number ??
      row.count_number ??
      row.serial_number ??
      row.batch_number ??
      row.location_name ??
      "Record",
  );
}

export default function InventoryPage() {
  const [sectionId, setSectionId] = useState("balances");
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [pagination, setPagination] = useState<{
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  }>();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [alertCounts, setAlertCounts] = useState<{
    lowStock: number | null;
    expiry: number | null;
  }>({ lowStock: null, expiry: null });
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<{
    row: InventoryRow;
    action: Action;
  } | null>(null);
  const requestId = useRef(0);
  const section =
    sections.find((item) => item.id === sectionId) ?? sections[0]!;
  const load = useCallback(async () => {
    const current = ++requestId.current;
    if (
      section.id === "opening" ||
      (section.id === "fefo" && !filters.product_variant_id)
    ) {
      setRows([]);
      setPagination(undefined);
      setBusy(false);
      setError("");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const params: Record<string, string | number | boolean | undefined> = {
        page,
        limit: 20,
      };
      if (section.searchable && search.trim()) params.search = search.trim();
      if (section.id === "expiry") params.days = filters.days || "90";
      for (const [key, value] of Object.entries(filters))
        if (value && key !== "days")
          params[key] =
            key === "from" || key === "to"
              ? new Date(value).toISOString()
              : value;
      const response = await inventoryGet(section.path, params);
      if (current !== requestId.current) return;
      setRows(
        Array.isArray(response.data)
          ? response.data
          : response.data
            ? [response.data]
            : [],
      );
      setPagination(response.pagination);
    } catch (e) {
      if (current === requestId.current) {
        setRows([]);
        setPagination(undefined);
        setError(getApiErrorMessage(e));
      }
    } finally {
      if (current === requestId.current) setBusy(false);
    }
  }, [filters, page, search, section]);
  useEffect(() => {
    const sequence = requestId;
    const timer = window.setTimeout(() => {
      void load();
    }, 250);
    return () => {
      window.clearTimeout(timer);
      sequence.current++;
    };
  }, [load]);
  useEffect(() => {
    let active = true;
    async function refresh() {
      const [low, expiry] = await Promise.allSettled([
        inventoryGet(inventoryPaths.lowStock, { page: 1, limit: 1 }),
        inventoryGet(inventoryPaths.expiry, { days: 90, page: 1, limit: 1 }),
      ]);
      if (!active) return;
      const count = (r: typeof low) =>
        r.status === "fulfilled"
          ? (r.value.pagination?.total ??
            (Array.isArray(r.value.data) ? r.value.data.length : 0))
          : null;
      setAlertCounts({ lowStock: count(low), expiry: count(expiry) });
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);
  function switchSection(id: string) {
    if (id === sectionId) return;
    requestId.current++;
    setRows([]);
    setPagination(undefined);
    setBusy(true);
    setSectionId(id);
    setPage(1);
    setSearch("");
    setFilters({});
    setNotice("");
    setError("");
  }
  async function createRecord(request: {
    path: string;
    method: "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
  }) {
    setSaving(true);
    setError("");
    try {
      await inventoryMutate(request.path, request.method, request.body);
      setCreating(false);
      setNotice("Saved successfully.");
      await load();
    } catch (e) {
      throw e;
    } finally {
      setSaving(false);
    }
  }
  const basePath = section.id.startsWith("archived-")
    ? section.path.replace("/archived", "")
    : section.path;
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6 pb-10">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Warehouse className="size-4" /> Pharmacy operations / Inventory
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">Inventory</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Manage stock, locations, batches, counts and replenishment.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void load()} disabled={busy}>
            <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} />
            Refresh
          </Button>
          {section.createLabel && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" />
              {section.createLabel}
            </Button>
          )}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          {
            label: "Low stock alerts",
            value: alertCounts.lowStock,
            icon: AlertTriangle,
            id: "low-stock",
          },
          {
            label: "Expired or expiring within 90 days",
            value: alertCounts.expiry,
            icon: ShieldAlert,
            id: "expiry",
          },
        ].map(({ label, value, icon: Icon, id }) => (
          <button
            type="button"
            key={id}
            onClick={() => switchSection(id)}
            className="rounded-xl text-left focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Card className="h-full py-0 transition hover:ring-primary/40">
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-1 text-2xl font-semibold">
                    {value === null ? "—" : value.toLocaleString()}
                  </p>
                </div>
                <span className="rounded-xl bg-primary/10 p-3 text-primary">
                  <Icon className="size-5" />
                </span>
              </CardContent>
            </Card>
          </button>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[235px_minmax(0,1fr)]">
        <Card className="h-fit py-3">
          <CardHeader className="px-3 pb-2">
            <CardTitle className="text-sm">Inventory workspace</CardTitle>
            <CardDescription>Choose an operation</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-1 px-2 sm:grid-cols-3 lg:block lg:space-y-1">
            {sections.filter((s) => s.id !== "archived-locations").map((s) => {
              const Icon = s.icon;
              const active = sectionId === s.id || (s.id === "locations" && sectionId === "archived-locations");
              return (
                <button
                  type="button"
                  key={s.id}
                  aria-current={active ? "page" : undefined}
                  onClick={() => switchSection(s.id)}
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{s.label}</span>
                </button>
              );
            })}
          </CardContent>
        </Card>
        <Card className="min-w-0 py-0">
          <CardHeader className="border-b px-5 py-4">
            <div className="flex flex-col gap-4">
              <div>
                <CardTitle>{section.label}</CardTitle>
                <CardDescription className="mt-1">
                  {section.description}
                </CardDescription>
              </div>
              {(sectionId === "locations" || sectionId === "archived-locations") && (
                <div className="flex flex-wrap gap-2" aria-label="Location views">
                  <Button type="button" variant={sectionId === "locations" ? "default" : "outline"} aria-pressed={sectionId === "locations"} onClick={() => switchSection("locations")}>Locations</Button>
                  <Button type="button" variant={sectionId === "archived-locations" ? "default" : "outline"} aria-pressed={sectionId === "archived-locations"} onClick={() => switchSection("archived-locations")}><Archive className="size-4" /> Archived locations</Button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {section.searchable && (
                  <label className="relative">
                    <span className="sr-only">Search {section.label}</span>
                    <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      className="w-56 pl-8"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search records"
                    />
                  </label>
                )}
                <InventoryFilters
                  key={section.id}
                  sectionId={section.id}
                  filters={filters}
                  onChange={(next) => {
                    setFilters(next);
                    setPage(1);
                  }}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {error && (
              <div
                role="alert"
                className="m-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
              >
                {error}
              </div>
            )}
            {notice && (
              <div
                role="status"
                className="m-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm text-emerald-700"
              >
                {notice}
              </div>
            )}
            {busy && !rows.length ? (
              <div className="flex min-h-56 items-center justify-center text-sm text-muted-foreground">
                <LoaderCircle className="mr-2 size-4 animate-spin" />
                Loading inventory…
              </div>
            ) : rows.length === 0 ? (
              <div className="flex min-h-56 flex-col items-center justify-center px-6 text-center">
                <span className="rounded-2xl bg-muted p-4">
                  <Package className="size-6 text-muted-foreground" />
                </span>
                <p className="mt-3 font-medium">
                  {section.id === "opening"
                    ? "Record your starting stock"
                    : section.id === "fefo" && !filters.product_variant_id
                      ? "Select a product variant"
                      : "No records found"}
                </p>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  {error
                    ? "Please review the error above."
                    : section.id === "opening"
                      ? "Use the button above to add your initial stock."
                      : section.id === "fefo" && !filters.product_variant_id
                        ? "Choose a product to see available batches in expiry order."
                        : "Records will appear here when available."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-180 text-left text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Record</th>
                      {section.columns.map((k) => (
                        <th key={k} className="px-4 py-3 font-medium">
                          {labelize(k)}
                        </th>
                      ))}
                      {section.actions && (
                        <th className="px-4 py-3 font-medium">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((row, i) => (
                      <tr
                        key={String(
                          row.id ??
                            `${row.product_variant_id}-${row.location_id}-${i}`,
                        )}
                        className="hover:bg-muted/30"
                      >
                        <td className="max-w-52 px-4 py-3 font-medium">
                          {rowTitle(row)}
                        </td>
                        {section.columns.map((k) => (
                          <td key={k} className="max-w-48 px-4 py-3">
                            <span
                              className="block truncate"
                              title={textValue(row[k], k)}
                            >
                              {textValue(row[k], k)}
                            </span>
                          </td>
                        ))}
                        {section.actions && (
                          <td className="px-4 py-3">
                            <div className="flex max-w-72 flex-wrap gap-1">
                              {section.actions(row).map((action) => (
                                <Button
                                  key={action.label}
                                  size="xs"
                                  variant="outline"
                                  onClick={() => setSelected({ row, action })}
                                >
                                  {action.label}
                                </Button>
                              ))}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {pagination && (
              <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
                <span>
                  {pagination.total
                    ? `${(pagination.page - 1) * pagination.limit + 1}–${Math.min(pagination.page * pagination.limit, pagination.total)} of ${pagination.total}`
                    : "No results"}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1 || busy}
                    onClick={() => setPage((n) => n - 1)}
                  >
                    Previous
                  </Button>
                  <span>
                    Page {pagination.page} of{" "}
                    {Math.max(pagination.totalPages, 1)}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= pagination.totalPages || busy}
                    onClick={() => setPage((n) => n + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      {creating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setCreating(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="inventory-create-title" className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl">
            <header className="flex items-center justify-between border-b p-5"><div><h2 id="inventory-create-title" className="text-lg font-semibold">{section.createLabel}</h2><p className="text-sm text-muted-foreground">{section.description}</p></div><button type="button" aria-label="Close" disabled={saving} onClick={() => setCreating(false)} className="rounded-md p-2 hover:bg-muted"><X className="size-5" /></button></header>
            <InventoryCreateForm key={section.id} section={section.id} onCancel={() => setCreating(false)} onSubmit={createRecord} busy={saving} />
          </section>
        </div>
      )}
      {selected && (
        <WorkflowDialog
          sectionId={section.id}
          row={selected.row}
          action={selected.action}
          basePath={basePath}
          onClose={() => setSelected(null)}
          onSaved={() => {
            setSelected(null);
            setNotice("Saved successfully.");
            void load();
          }}
        />
      )}
    </div>
  );
}
