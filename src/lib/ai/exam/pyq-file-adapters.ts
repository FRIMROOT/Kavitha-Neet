import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";
import { parse } from "csv-parse/sync";
import { parquetMetadataAsync, parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";

const MAX_FILE_BYTES = 16 * 1024 * 1024;
const BATCH_SIZE = 100;

export async function readPyqSource(path: string, offset = 0) {
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("Invalid import offset.");
  if ((await stat(path)).size > MAX_FILE_BYTES) throw new Error("Split source files larger than 16 MB before staging.");
  const bytes = await readFile(path);
  if (bytes.byteLength > MAX_FILE_BYTES) throw new Error("Source exceeds the staging size limit.");
  const fileSha256 = createHash("sha256").update(bytes).digest("hex");
  let rows: unknown[];
  let nextOffset: number | null;
  if (extname(path).toLowerCase() === ".parquet") {
    const file = Uint8Array.from(bytes).buffer;
    const metadata = await parquetMetadataAsync(file, { parsers: {} });
    const total = Number(metadata.num_rows);
    const end = Math.min(total, offset + BATCH_SIZE);
    rows = offset < total ? await parquetReadObjects({ file, metadata, compressors, rowStart: offset, rowEnd: end }) : [];
    nextOffset = end < total ? end : null;
  } else {
    const source = bytes.toString("utf8").replace(/^\uFEFF/, "");
    let records: unknown;
    switch (extname(path).toLowerCase()) {
      case ".json": records = JSON.parse(source); break;
      case ".jsonl": records = source.split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line)); break;
      case ".csv":
        records = parse(source, {
          skip_empty_lines: true, trim: true, max_record_size: 65536,
          columns: (headers: string[]) => {
            if (new Set(headers).size !== headers.length) throw new Error("Duplicate CSV headers.");
            return headers;
          },
        });
        break;
      default: throw new Error("Choose a JSON, JSONL, CSV, or Parquet source file.");
    }
    if (!Array.isArray(records)) throw new Error("A JSON source must contain an array of rows.");
    rows = records.slice(offset, offset + BATCH_SIZE);
    nextOffset = offset + rows.length < records.length ? offset + rows.length : null;
  }
  return { rows, fileSha256, nextOffset };
}
