import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";
import { toXlsx } from "./xlsx";
import { crc32, zip } from "./zip";

/** Reads a ZIP back through its central directory, checking each entry's CRC. */
function unzip(bytes: Uint8Array) {
  const b = Buffer.from(bytes);
  const eocd = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = b.readUInt16LE(eocd + 10);
  let p = b.readUInt32LE(eocd + 16);
  const out = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    expect(b.readUInt32LE(p)).toBe(0x02014b50);
    const crc = b.readUInt32LE(p + 16);
    const size = b.readUInt32LE(p + 20);
    const nameLen = b.readUInt16LE(p + 28);
    const local = b.readUInt32LE(p + 42);
    const name = b.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const dataStart = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const data = inflateRawSync(b.subarray(dataStart, dataStart + size));
    expect(crc32(data)).toBe(crc);
    out.set(name, data.toString("utf8"));
    p += 46 + nameLen;
  }
  return out;
}

const table = {
  name: "بیماران",
  columns: [
    { key: "name", header: "نام", description: "نام حیوان" },
    { key: "w", header: "وزن", description: "کیلوگرم" },
    { key: "note", header: "یادداشت", description: "" },
  ],
  rows: [
    ["جکی", 32.5, "=HYPERLINK(\"http://x\")"],
    ['رکس "کوچک"', null, "خط اول\nخط دوم"],
  ],
};

describe("export writers", () => {
  it("CSV: BOM, quoting, and formulas neutralized", () => {
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(toCsv(table));
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain(`جکی,32.5,"'=HYPERLINK(""http://x"")"`);
    expect(text).toContain(`"رکس ""کوچک""",,"خط اول\nخط دوم"`);
  });

  it("ZIP round-trips with correct CRCs and UTF-8 names", () => {
    const files = unzip(zip([{ name: "داده/a.txt", data: new TextEncoder().encode("سلام".repeat(500)) }]));
    expect(files.get("داده/a.txt")).toBe("سلام".repeat(500));
  });

  it("XLSX: a right-to-left sheet per table plus the dictionary, numbers as numbers", () => {
    const files = unzip(toXlsx([table]));
    expect([...files.keys()]).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/styles.xml"]));
    expect(files.get("xl/workbook.xml")).toContain('name="بیماران"');
    expect(files.get("xl/workbook.xml")).toContain('name="راهنمای داده"');
    const sheet = files.get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain('rightToLeft="1"');
    expect(sheet).toContain('<c r="B2"><v>32.5</v></c>');
    expect(sheet).toContain("&apos;=HYPERLINK".replace("&apos;", "'")); // stored as text, prefixed
    expect(sheet).toContain("رکس &quot;کوچک&quot;");
  });
});
