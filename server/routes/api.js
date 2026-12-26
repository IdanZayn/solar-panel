const express = require("express");
const ExcelJS = require("exceljs");
const createCsvWriter = require("csv-writer").createObjectCsvStringifier;
const router = express.Router();
const pool = require("../db");

router.get("/table", async (req, res) => {
    try {

        const result = await pool.query(`
            SELECT
                datetime,
                co2_total,
                tree_total,
                coal_total
            FROM data_daily_recap
            ORDER BY datetime DESC
            LIMIT 100
        `);

        res.json(result.rows);

    } catch(err) {

        console.log(err);

        res.status(500).json({
            error:"Database Error"
        });

    }
});

function bacaRentangTanggal(query){
    const { start, end } = query || {};
    const polaTanggal = /^\d{4}-\d{2}-\d{2}$/;
    if(start && !polaTanggal.test(start)){
        return { error: "Format tanggal awal tidak valid" };
    }
    if(end && !polaTanggal.test(end)){
        return { error: "Format tanggal akhir tidak valid" };
    }
    if(start && end && start > end){
        return { error: "Tanggal awal harus lebih awal dari tanggal akhir" };
    }
    return { start: start || null, end: end || null };
}


async function ambilRekapHarian(rentang){
    const kondisi = [];
    const params = [];
    if(rentang.start){
        params.push(rentang.start);
        kondisi.push(`datetime >= $${params.length}::date`);
    }
    if(rentang.end){
        params.push(rentang.end);
        kondisi.push(`datetime < $${params.length}::date + INTERVAL '1 day'`);
    }
    const where = kondisi.length ? ("WHERE " + kondisi.join(" AND ")) : "";
    const sql = `
        SELECT
            datetime,
            co2_total,
            tree_total,
            coal_total
        FROM data_daily_recap
        ${where}
        ORDER BY datetime DESC
    `;
    return pool.query(sql, params);
}

function namaBerkasRekap(rentang, ekstensi){
    if(!rentang.start && !rentang.end){
        return `data_daily_recap_semua.${ekstensi}`;
    }
    const awal = rentang.start || "awal";
    const akhir = rentang.end || "sekarang";
    return `data_daily_recap_${awal}_to_${akhir}.${ekstensi}`;
}

router.get("/table/export/csv", async (req, res) => {
    try {
        const rentang = bacaRentangTanggal(req.query);
        if(rentang.error){
            return res.status(400).send(rentang.error);
        }
        console.log(
            "Download CSV data_daily_recap:",
            rentang.start || "(tanpa batas awal)",
            "-",
            rentang.end || "(tanpa batas akhir)"
        );
        const result = await ambilRekapHarian(rentang);
        if(result.rows.length === 0){
            return res.status(404).send("Tidak ada data pada rentang tanggal tersebut.");
        }
        const csvWriter = createCsvWriter({
            header: Object.keys(result.rows[0]).map(column => ({ id: column, title: column }))
        });
        const csv = csvWriter.getHeaderString() + csvWriter.stringifyRecords(result.rows);
        const filename = namaBerkasRekap(rentang, "csv");
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.write("\ufeff");
        res.send(csv);
    } catch(err){
        console.error("Export CSV data_daily_recap Error:", err);
        res.status(500).send("Gagal download CSV: " + err.message);
    }
});

router.get("/table/export/excel", async (req, res) => {
    try {
        const rentang = bacaRentangTanggal(req.query);
        if(rentang.error){
            return res.status(400).send(rentang.error);
        }
        console.log(
            "Download Excel data_daily_recap:",
            rentang.start || "(tanpa batas awal)",
            "-",
            rentang.end || "(tanpa batas akhir)"
        );
        const result = await ambilRekapHarian(rentang);
        if(result.rows.length === 0){
            return res.status(404).send("Tidak ada data pada rentang tanggal tersebut.");
        }
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("data_daily_recap");
        sheet.columns = Object.keys(result.rows[0]).map(column => ({
            header: column,
            key: column,
            width: 20
        }));
        result.rows.forEach(row => sheet.addRow(row));
        sheet.views = [{ state: "frozen", ySplit: 1 }];
        sheet.autoFilter = {
            from: "A1",
            to: `${String.fromCharCode(65 + sheet.columns.length - 1)}1`
        };
        const filename = namaBerkasRekap(rentang, "xlsx");
        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        await workbook.xlsx.write(res);
        res.end();
    } catch(err){
        console.error("Export Excel data_daily_recap Error:", err);
        res.status(500).send("Gagal download Excel: " + err.message);
    }
});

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
