import "dotenv/config";
import { readFile, mkdir, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { pool } from "../config/database.js";
import { importMedicineReference } from "../services/medicine-reference-import.service.js";
import { importReferenceCatalog } from "../services/medicine-reference-catalog.service.js";

if(!process.env.DATABASE_URL)throw Error("DATABASE_URL is required.");
const db=new URL(process.env.DATABASE_URL);
if(!["localhost","127.0.0.1","::1","[::1]"].includes(db.hostname))throw Error("This import is restricted to a local database.");
const source=await readFile(fileURLToPath(new URL("../../../../data/medicine-source/dgda-allopathic.json",import.meta.url)));
const hash=createHash("sha256").update(source).digest("hex");
if(hash!=="527ec1d0c2dc61c7daba9b9b5988abd17219176e16eb0a693f66543e7eb1cb9c")throw Error("The source file differs from the reviewed dataset.");
const rows=JSON.parse(source.toString("utf8"));
if(!Array.isArray(rows))throw Error("The medicine source is invalid.");
const directory=fileURLToPath(new URL("../../../../data/backups/",import.meta.url));await mkdir(directory,{recursive:true});
const backup=path.join(directory,`before-medicine-library-${new Date().toISOString().replace(/[:.]/g,"-")}-${randomBytes(4).toString("hex")}.dump`);
const env={...process.env,PGHOST:db.hostname.replace(/^\[|\]$/g,""),PGPORT:db.port||"5432",PGUSER:decodeURIComponent(db.username),PGPASSWORD:decodeURIComponent(db.password),PGDATABASE:decodeURIComponent(db.pathname.slice(1)),...(db.searchParams.get("sslmode")?{PGSSLMODE:db.searchParams.get("sslmode")!}:{})};
const dumped=spawnSync("pg_dump",["--format=custom","--no-owner","--file",backup],{env,encoding:"utf8",windowsHide:true});
const backupStat=await stat(backup).catch(()=>null);
if(dumped.status!==0||!backupStat?.size)throw Error("Database backup failed; import was not started.");
const check=spawnSync("pg_restore",["--list",backup],{encoding:"utf8",windowsHide:true});
if(check.status!==0||!check.stdout.includes("TABLE DATA"))throw Error("Backup verification failed; import was not started.");
console.log(`Verified backup: ${backup}`);
const client=await pool.connect();
try{
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(20261207, 2)");
  const count=await importMedicineReference(client,hash,rows);
  if(count!==33086)throw Error(`Unexpected human-use count: ${count}.`);
  console.log(`Stored ${count} source records. Creating products...`);
  const result=await importReferenceCatalog(client,hash,40000);
  const verified=await client.query<{total:number;linked:number}>("SELECT count(*)::int total,count(product_variant_id)::int linked FROM medicine_reference_library WHERE source_key=$1",[hash]);
  if(result.remaining!==0||verified.rows[0]?.total!==count||verified.rows[0]?.linked!==count)throw Error("Post-import verification failed.");
  await client.query("COMMIT");
  console.log(JSON.stringify({sourceRecords:count,...result}));
}catch(error){await client.query("ROLLBACK");throw error;}
finally{client.release();await pool.end();}
