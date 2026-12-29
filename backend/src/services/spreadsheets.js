const { inflateRawSync } = require("node:zlib");
const { assert } = require("../scoring/common");
const limit = 1024 * 1024;
const safeCell = value => {
    const string = String(value ?? "");
    return '"' + (/^[\s]*[=+@-]/.test(string) ? "'" + string : string).replaceAll('"', '""') + '"';
};
function csv(rows) {
    return "\uFEFF" + rows.map(row => row.map(safeCell).join(",")).join("\r\n") + "\r\n";
}
function csvCells(text) {
    const rows = [];
    let row = [], value = "", quoted = false, closed = false;
    for (let i = 0; i <= text.length; i++) {
        const char = text[i];
        if (quoted) {
            assert(char !== undefined, "An uploaded CSV cell has an unclosed quote");
            if (char === '"' && text[i + 1] === '"') { value += '"'; i++; }
            else if (char === '"') { quoted = false; closed = true; }
            else value += char;
        } else if (char === '"' && !value && !closed) quoted = true;
        else if (char === "," || char === "\r" || char === "\n" || char === undefined) {
            row.push(value);
            value = "";
            closed = false;
            if (char !== ",") {
                rows.push(row);
                row = [];
                if (char === "\r" && text[i + 1] === "\n") i++;
            }
        } else {
            assert(!closed && char !== '"', "Invalid quoted cell in CSV");
            value += char;
        }
    }
    return rows;
}
function inspectZip(buffer) {
    const end = buffer.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
    assert(end >= 0 && end + 22 <= buffer.length && buffer.readUInt32LE(0) === 0x04034b50, "Invalid Excel ZIP archive");
    const count = buffer.readUInt16LE(end + 10), start = buffer.readUInt32LE(end + 16);
    assert(count <= 300 && start < end && !buffer.readUInt16LE(end + 4) && !buffer.readUInt16LE(end + 6), "Excel ZIP layout is unsupported");
    let cursor = start, total = 0, hasWorkbook = false;
    for (let i = 0; i < count; i++) {
        assert(cursor + 46 <= end && buffer.readUInt32LE(cursor) === 0x02014b50, "Invalid Excel ZIP index");
        const packed = buffer.readUInt32LE(cursor + 20), size = buffer.readUInt32LE(cursor + 24), nameLength = buffer.readUInt16LE(cursor + 28);
        const extraLength = buffer.readUInt16LE(cursor + 30), commentLength = buffer.readUInt16LE(cursor + 32);
        const flags = buffer.readUInt16LE(cursor + 8);
        assert(!(flags & 1) && [0,8].includes(buffer.readUInt16LE(cursor + 10)) && total + size <= 12 * limit, "Excel archive is too large or encrypted");
        const local = buffer.readUInt32LE(cursor + 42);
        assert(local + 30 <= start && buffer.readUInt32LE(local) === 0x04034b50, "Invalid Excel member");
        const dataStart = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
        assert(dataStart + packed <= start, "Invalid Excel member bounds");
        if (buffer.readUInt16LE(cursor + 10) === 0) assert(packed === size, "Invalid Excel member size");
        else {
            let actual;
            try { actual = inflateRawSync(buffer.subarray(dataStart, dataStart + packed), { maxOutputLength: size + 1 }).length; }
            catch { assert(false, "Excel member exceeds its declared size or is corrupt"); }
            assert(actual === size, "Invalid Excel member size");
        }
        total += size;
        const name = buffer.toString("utf8", cursor + 46, cursor + 46 + nameLength);
        assert(!name.includes("..") && !name.includes("\\") && !name.startsWith("/") && !name.toLowerCase().includes("vbaproject"),
            "The workbook contains an unsupported entry");
        if (name === "xl/workbook.xml") hasWorkbook = true;
        cursor += 46 + nameLength + extraLength + commentLength;
    }
    assert(hasWorkbook && cursor <= end, "Only standard XLSX workbooks are supported");
}
async function parseFile(filename, data) {
    assert(typeof filename === "string" && /\.(csv|xlsx)$/i.test(filename) && typeof data === "string" &&
        data.length > 0 && data.length <= Math.ceil(limit / 3) * 4 && /^[A-Za-z0-9+/]+={0,2}$/.test(data),
    "Choose a CSV or XLSX file of at most 1 MB");
    const bytes = Buffer.from(data, "base64");
    assert(bytes.length <= limit, "Choose a file of at most 1 MB");
    let cells;
    if (/\.xlsx$/i.test(filename)) {
        inspectZip(bytes);
        const Excel = require("exceljs");
        try {
            const workbook = new Excel.Workbook();
            await workbook.xlsx.load(bytes);
            assert(workbook.worksheets.length === 1, "Use a workbook with one worksheet");
            const sheet = workbook.worksheets[0];
            assert(sheet.rowCount <= 501 && sheet.columnCount <= 40, "Use at most 500 rows and 40 columns");
            cells = [];
            for (let i = 1; i <= sheet.rowCount; i++) {
                const row = sheet.getRow(i);
                cells.push(Array.from({ length: sheet.columnCount }, (_, j) => {
                    const cell = row.getCell(j + 1);
                    assert(cell.type !== Excel.ValueType.Formula && cell.type !== Excel.ValueType.Error, "Replace Excel formulas and errors with values");
                    if (cell.value instanceof Date) return cell.value.toISOString();
                    return cell.text;
                }));
            }
        } catch (err) { if (err.status) throw err; assert(false, "The XLSX workbook could not be read"); }
    } else {
        const decoded = new TextDecoder("utf-8", { fatal: true });
        let text;
        try { text = decoded.decode(bytes); } catch { assert(false, "Save the CSV as UTF-8"); }
        assert(!text.includes("\u0000"), "Invalid CSV content");
        cells = csvCells(text);
    }
    const headers = cells.shift()?.map(item => item.trim().toLowerCase());
    assert(headers?.length && headers.length <= 40 && headers.every(Boolean) && new Set(headers).size === headers.length,
        "Use the column headers from the downloadable template");
    const rows = cells.map((row, i) => ({ row, line: i + 2 })).filter(item => item.row.some(value => value.trim()));
    assert(rows.length >= 1 && rows.length <= 500, "Provide between 1 and 500 records");
    return { headers, rows: rows.map(({ row, line }) => {
        const values = Object.fromEntries(headers.map((key, i) => [key, (row[i] || "").trim()]));
        const error = row.slice(headers.length).some(value => value.trim()) || Object.values(values).some(v => v.length > 1000);
        return { line, values, error: error ? "Too many columns or an overlong value" : null };
    }) };
}
module.exports = { csv, csvCells, parseFile, inspectZip };
