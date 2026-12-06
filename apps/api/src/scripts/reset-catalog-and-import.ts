import "dotenv/config";
import { readFile, mkdir, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { pool } from "../config/database.js";
import { resetCatalogAndSeed, type StarterMedicine } from "../services/catalog-starter-reset.service.js";

// An explicit flag prevents an accidental invocation of the destructive reset.
if (process.env.PMS_ALLOW_CATALOG_RESET !== "YES") throw new Error("Set PMS_ALLOW_CATALOG_RESET=YES to run the catalog reset.");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const dbUrl = new URL(process.env.DATABASE_URL);
if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(dbUrl.hostname)) throw new Error("This reset is restricted to a local database.");
const sourcePath=fileURLToPath(new URL("../../../../data/medicine-source/starter-1000.json",import.meta.url));
const data=JSON.parse(await readFile(sourcePath,"utf8")) as {records:StarterMedicine[]};
if (!Array.isArray(data.records) || data.records.length!==1000 || data.records.some(row=>[row.brand,row.generic,row.strength,row.form,row.manufacturer,row.registration].some(value=>typeof value!=="string"||!value.trim()))) throw new Error("Starter selection is invalid.");
const backupDirectory=fileURLToPath(new URL("../../../../data/backups/",import.meta.url));
await mkdir(backupDirectory,{recursive:true});
const backupPath=path.join(backupDirectory,`before-catalog-reset-${new Date().toISOString().replace(/[:.]/g,"-")}-${randomBytes(4).toString("hex")}.dump`);
const pgEnv={...process.env,PGHOST:dbUrl.hostname.replace(/^\[|\]$/g,""),PGPORT:dbUrl.port||"5432",PGUSER:decodeURIComponent(dbUrl.username),PGPASSWORD:decodeURIComponent(dbUrl.password),PGDATABASE:decodeURIComponent(dbUrl.pathname.slice(1)),...(dbUrl.searchParams.get("sslmode")?{PGSSLMODE:dbUrl.searchParams.get("sslmode")!}:{})};
const dumped=spawnSync("pg_dump",["--format=custom","--no-owner","--file",backupPath],{env:pgEnv,encoding:"utf8",windowsHide:true});
const backupStat=await stat(backupPath).catch(()=>null);
if (dumped.status!==0 || !backupStat || backupStat.size===0) throw new Error("Backup failed; the reset was not started. Ensure pg_dump is available and compatible.");
const inspected=spawnSync("pg_restore",["--list",backupPath],{encoding:"utf8",windowsHide:true});
if (inspected.status!==0 || !inspected.stdout.includes("TABLE DATA")) throw new Error("Backup verification failed; the reset was not started.");
console.log(`Verified backup: ${backupPath}`);
const client=await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(20261207, 1)");
  const result=await resetCatalogAndSeed(client,data.records);
  const count=await client.query<{products:number;medicines:number;movements:number}>("SELECT (SELECT count(*)::int FROM products) products,(SELECT count(*)::int FROM medicines) medicines,(SELECT count(*)::int FROM stock_movements) movements");
  if (count.rows[0]?.products!==1000 || count.rows[0]?.medicines!==1000 || count.rows[0]?.movements!==0) throw new Error("Post-import verification failed.");
  await client.query("COMMIT");
  console.log(JSON.stringify(result));
} catch(error) {await client.query("ROLLBACK");throw error;}
finally {client.release();await pool.end();}
