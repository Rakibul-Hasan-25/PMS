import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";

// The source is a DGDA-derived registry, not a sales or popularity ranking.
// Select across generics in order of distinct listed products, then round-robin
// between them. This is a reproducible, broad starter set for owner review.
const source = new URL("../../../data/medicine-source/dgda-allopathic.json", import.meta.url);
const destination = new URL("../../../data/medicine-source/starter-1000.json", import.meta.url);
const raw = await readFile(source);
const rows = JSON.parse(raw.toString("utf8"));
const clean = value => typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
const groups = new Map();
const used = new Set();
for (const row of rows) {
  if (clean(row["Use for"]).toLowerCase() !== "human") continue;
  const item = {
    brand: clean(row["Brand Name"]), generic: clean(row["Generic Name"]),
    strength: clean(row.Strength), form: clean(row["Dosage Description"]),
    manufacturer: clean(row["Name of the Pharmaceutical"]), registration: clean(row.DAR),
  };
  if (Object.values(item).some(value => !value || value === "-")) continue;
  if (item.brand.length > 100 || item.strength.length > 100 || item.form.length > 100 || `${item.brand} ${item.strength} ${item.form}`.length > 200) continue;
  const key = [item.brand,item.strength,item.form].join("|").toLowerCase();
  if (used.has(key)) continue;
  used.add(key);
  const name = item.generic.toLowerCase();
  if (!groups.has(name)) groups.set(name, []);
  groups.get(name).push(item);
}
const sortedGroups = [...groups.values()].sort((a,b) => b.length-a.length || a[0].generic.localeCompare(b[0].generic)).slice(0, 125);
// Sort by a stable digest so the source's manufacturer ordering does not
// automatically favor whichever manufacturer appears first in the file.
const digest = item => createHash("sha256").update(JSON.stringify(item)).digest("hex");
for (const group of sortedGroups) group.sort((a,b) => digest(a).localeCompare(digest(b)));
const selected=[];
for (let i=0; selected.length<1000; i++) {
  let added=false;
  for (const group of sortedGroups) if (group[i] && selected.length<1000) { selected.push(group[i]); added=true; }
  if (!added) throw new Error("Not enough valid records for the starter selection.");
}
await mkdir(new URL("../../../data/medicine-source/", import.meta.url), {recursive:true});
await writeFile(destination, JSON.stringify({
  source:"https://github.com/sabsar42/Bangladesh-Medicine-Data-Analysis/blob/main/datasets/allopathic.json",
  source_sha256:createHash("sha256").update(raw).digest("hex"),
  selection:"Human-use records, complete source fields, deduplicated by brand/strength/form; round-robin across the 125 generics with the most distinct listed products. This is not a sales ranking.",
  selected_count:selected.length,
  records:selected,
}, null, 2)+"\n");
console.log(`Prepared ${selected.length} human-use records across ${new Set(selected.map(x=>x.generic)).size} generics.`);
