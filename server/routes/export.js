const express = require("express");
const ExcelJS = require("exceljs");
const createCsvWriter = require("csv-writer").createObjectCsvStringifier;
const pool = require("../db");

const router = express.Router();

// Harus sama dengan CHART_START / CHART_END di socket.js
const CHART_START = "07:00:00";
const CHART_END = "18:59:00";

// Baca ?start=YYYY-MM-DDTHH:MM&end=YYYY-MM-DDTHH:MM dari query string.
// Keduanya kosong -> pakai rentang default (hari ini, CHART_START - CHART_END).
// Hanya salah satu diisi, format salah, atau start >= end -> error.
function bacaRentang(query){
    const { start, end } = query || {};
    if(!start && !end){
        return { useDefault: true };
    }
    const polaDatetime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    if(!start || !end){
        return { error: "Isi tanggal & jam awal dan akhir, atau kosongkan keduanya untuk memakai rentang harian default." };
    }
    if(!polaDatetime.test(start) || !polaDatetime.test(end)){
        return { error: "Format tanggal & jam tidak valid" };
    }
    if(start >= end){
        return { error: "Tanggal & jam awal harus lebih awal dari tanggal & jam akhir" };
    }
    return { useDefault: false, start, end };
}

// Nama file unduhan, mengikuti rentang yang dipilih (atau tanggal hari ini bila default)
function namaBerkas(awalan, rentang, ekstensi){
    if(rentang.useDefault){
        const hariIni = new Date().toISOString().slice(0, 10);
        return `${awalan}_${hariIni}_0700_1859.${ekstensi}`;
    }
    const bersih = (s) => s.replace("T", "_").replace(":", "");
    return `${awalan}_${bersih(rentang.start)}_to_${bersih(rentang.end)}.${ekstensi}`;
}

router.get("/csv", async (req, res) => {
    try {
        const rentang = bacaRentang(req.query);
        if(rentang.error){
            return res.status(400).send(rentang.error);
        }
        let sql, params;
        if(rentang.useDefault){
            sql = `
                SELECT *
                FROM data_power_realtime
                WHERE datetime >= CURRENT_DATE + TIME '${CHART_START}'
                AND datetime <= CURRENT_DATE + TIME '${CHART_END}'
                ORDER BY datetime DESC
            `;
            params = [];
        } else {
            sql = `
                SELECT *
                FROM data_power_realtime
                WHERE datetime >= $1::timestamp
                AND datetime <= $2::timestamp
                ORDER BY datetime DESC
            `;
            params = [
                rentang.start.replace("T", " ") + ":00",
                rentang.end.replace("T", " ") + ":00"
            ];
        }
        console.log(
            "Download CSV:",
            rentang.useDefault ? "default (hari ini, 07:00-18:59)" : `${rentang.start} - ${rentang.end}`
        );
        const result = await pool.query(
            sql,
            params
        );
        if (result.rows.length === 0) {
            return res
                .status(404)
                .send(
                    "Tidak ada data pada rentang tanggal & jam tersebut."
                );
        }
        const csvWriter =
            createCsvWriter({
                header:
                    Object.keys(
                        result.rows[0]
                    ).map(column => ({
                        id: column,
                        title: column
                    }))
            });
        const csv =
            csvWriter.getHeaderString()
            +
            csvWriter.stringifyRecords(
                result.rows
            );
        const filename = namaBerkas("data_power_realtime", rentang, "csv");
        res.setHeader(
            "Content-Type",
            "text/csv; charset=utf-8"
        );
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${filename}"`
        );
        res.write("\ufeff");
        res.send(csv);
    }
    catch (err) {
        console.error(
            "Export CSV Error:",
            err
        );
        res
            .status(500)
            .send(
                "Gagal download CSV: " +
                err.message
            );
    }
});
router.get("/excel", async (req, res) => {
    try {
        const rentang = bacaRentang(req.query);
        if(rentang.error){
            return res.status(400).send(rentang.error);
        }
        let sql, params;
        if(rentang.useDefault){
            sql = `
                SELECT *
                FROM data_power_realtime
                WHERE datetime >= CURRENT_DATE + TIME '${CHART_START}'
                AND datetime <= CURRENT_DATE + TIME '${CHART_END}'
                ORDER BY datetime DESC
            `;
            params = [];
        } else {
            sql = `
                SELECT *
                FROM data_power_realtime
                WHERE datetime >= $1::timestamp
                AND datetime <= $2::timestamp
                ORDER BY datetime DESC
            `;
            params = [
                rentang.start.replace("T", " ") + ":00",
                rentang.end.replace("T", " ") + ":00"
            ];
        }
        console.log(
            "Download Excel:",
            rentang.useDefault ? "default (hari ini, 07:00-18:59)" : `${rentang.start} - ${rentang.end}`
        );
        const result = await pool.query(
            sql,
            params
        );
        if (result.rows.length === 0) {
            return res
                .status(404)
                .send(
                    "Tidak ada data pada rentang tanggal & jam tersebut."
                );
        }
        const workbook =
            new ExcelJS.Workbook();
        const sheet =
            workbook.addWorksheet(
                "data_power_realtime"
            );
        sheet.columns =
            Object.keys(
                result.rows[0]
            ).map(column => ({
                header: column,
                key: column,
                width: 20
            }));

        result.rows.forEach(row => {
            sheet.addRow(row);
        });
        sheet.views = [
            {
                state: "frozen",
                ySplit: 1
            }
        ];
        sheet.autoFilter = {
            from: "A1",
            to:
                `${String.fromCharCode(
                    65 + sheet.columns.length - 1
                )}1`
        };
        const filename = namaBerkas("data_power_realtime", rentang, "xlsx");
        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${filename}"`
        );
        await workbook.xlsx.write(res);
        res.end();
    }
    catch (err) {
        console.error(
            "Export Excel Error:",
            err
        );
        res
            .status(500)
            .send(
                "Gagal download Excel: " +
                err.message
            );
    }
});
module.exports = router;
