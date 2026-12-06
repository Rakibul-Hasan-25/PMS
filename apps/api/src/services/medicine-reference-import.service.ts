import type { PoolClient } from "pg";

type SourceRow = Record<string, unknown>;
const stringOrNull = (value: unknown) => typeof value === "string" ? value.trim().replace(/\s+/g, " ") || null : null;

/** Store every human-use source row, including incomplete and duplicate rows. */
export async function importMedicineReference(client: PoolClient, sourceKey: string, input: SourceRow[]) {
  const selected = input.map((record,index) => ({ record, index })).filter(({record}) => stringOrNull(record["Use for"])?.toLowerCase() === "human");
  for (let offset=0; offset<selected.length; offset+=500) {
    const batch=selected.slice(offset,offset+500).map(({record,index})=>({
      source_row:index+1, registration_number:stringOrNull(record.DAR), brand_name:stringOrNull(record["Brand Name"]),
      generic_name:stringOrNull(record["Generic Name"]), strength:stringOrNull(record.Strength),
      dosage_form:stringOrNull(record["Dosage Description"]), manufacturer:stringOrNull(record["Name of the Pharmaceutical"]), source_record:record,
    }));
    await client.query(`INSERT INTO medicine_reference_library(source_key,source_row,registration_number,brand_name,generic_name,strength,dosage_form,manufacturer,source_record)
      SELECT $1,x.source_row,x.registration_number,x.brand_name,x.generic_name,x.strength,x.dosage_form,x.manufacturer,x.source_record
      FROM jsonb_to_recordset($2::jsonb) AS x(source_row int,registration_number text,brand_name text,generic_name text,strength text,dosage_form text,manufacturer text,source_record jsonb)
      ON CONFLICT(source_key,source_row) DO UPDATE SET registration_number=EXCLUDED.registration_number,brand_name=EXCLUDED.brand_name,generic_name=EXCLUDED.generic_name,strength=EXCLUDED.strength,dosage_form=EXCLUDED.dosage_form,manufacturer=EXCLUDED.manufacturer,source_record=EXCLUDED.source_record,updated_at=NOW()`,[sourceKey,JSON.stringify(batch)]);
  }
  return selected.length;
}
