const express = require("express");
const ExcelJS = require("exceljs");
const createCsvWriter = require("csv-writer").createObjectCsvStringifier;
const pool = require("../db");

const router = express.Router();

function tahunBerjalan(){
    return new Date().getFullYear();
}

function jendelaTahun(){
    const skr = tahunBerjalan();
    const tahun = [];
    for(let i = 4; i >= 0; i--){
        tahun.push(skr - i);
    }
    return tahun;
}

async function ambilRekapTahunan(){
    const tahunList = jendelaTahun();
    const result = await pool.query(
        `
        SELECT
            EXTRACT(YEAR FROM datetime)::INT AS tahun,
            ROUND(SUM(p_v)::numeric, 2) AS sum_p_v,
            ROUND(SUM(grid)::numeric, 2) AS sum_grid,
            ROUND(SUM(load)::numeric, 2) AS sum_load,
            ROUND(SUM(export_today)::numeric, 2) AS sum_export
        FROM data_power_realtime
        WHERE EXTRACT(YEAR FROM datetime) BETWEEN $1 AND $2
        GROUP BY EXTRACT(YEAR FROM datetime)
        ORDER BY EXTRACT(YEAR FROM datetime) ASC
        `,
        [tahunList[0], tahunList[tahunList.length - 1]]
    );

    // Tahun yang belum ada datanya diisi 0, bukan dihilangkan, supaya jumlah baris di file
    // unduhan selalu sama dengan jumlah batang di chart (5 baris).
    const idx = {};
    result.rows.forEach(row => { idx[row.tahun] = row; });
    return tahunList.map(th => {
        const row = idx[th];
        return {
            Tahun: th,
            PV: row ? Number(row.sum_p_v) : 0,
            Grid: row ? Number(row.sum_grid) : 0,
            Load: row ? Number(row.sum_load) : 0,
            Export: row ? Number(row.sum_export) : 0
        };
    });
}

router.get("/yearly/export/csv", async (req, res) => {
    try {
        const rows = await ambilRekapTahunan();
        const csvWriter = createCsvWriter({
            header: Object.keys(rows[0]).map(column => ({ id: column, title: column }))
        });
        const csv = csvWriter.getHeaderString() + csvWriter.stringifyRecords(rows);
        const tahunList = jendelaTahun();
        const filename = `trend_tahunan_${tahunList[0]}-${tahunList[tahunList.length - 1]}.csv`;
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.write("\ufeff");
        res.send(csv);
    } catch(err){
        console.error("Export CSV trend tahunan Error:", err);
        res.status(500).send("Gagal download CSV: " + err.message);
    }
});

router.get("/yearly/export/excel", async (req, res) => {
    try {
        const rows = await ambilRekapTahunan();
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("trend_tahunan");
        sheet.columns = Object.keys(rows[0]).map(column => ({
            header: column,
            key: column,
            width: 20
        }));
        rows.forEach(row => sheet.addRow(row));
        sheet.views = [{ state: "frozen", ySplit: 1 }];
        sheet.autoFilter = {
            from: "A1",
            to: `${String.fromCharCode(65 + sheet.columns.length - 1)}1`
        };
        const tahunList = jendelaTahun();
        const filename = `trend_tahunan_${tahunList[0]}-${tahunList[tahunList.length - 1]}.xlsx`;
        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        await workbook.xlsx.write(res);
        res.end();
    } catch(err){
        console.error("Export Excel trend tahunan Error:", err);
        res.status(500).send("Gagal download Excel: " + err.message);
    }
});

module.exports = router;
