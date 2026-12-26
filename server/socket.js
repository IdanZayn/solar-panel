const pool = require("./db");

const CHART_START = "07:00:00";
const CHART_END = "06:59:00"; // keesokan harinya (lewat tengah malam)

const SQL_CHART_TODAY = `
    SELECT
        datetime,
        p_v,
        pv_today,
        grid,
        load,
        export_today
    FROM data_power_realtime
    WHERE datetime >= CURRENT_DATE + TIME '${CHART_START}'
    AND datetime <= CURRENT_DATE + INTERVAL '1 day' + TIME '${CHART_END}'
    ORDER BY datetime DESC
`;

module.exports = function (io) {

    let clientCount = 0;
    let cacheData = null;
    let lastRealtime = null;
    function num(value) {

        if (
            value === null ||
            value === undefined ||
            value === "" ||
            !Number.isFinite(Number(value))
        ) {
            return 0;
        }

        return Number(value);
    }


    function time(value) {

        if (!value) return "";

        return new Date(value).toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
        });

    }


    function date(value) {

        if (!value) return "";

        return new Date(value).toLocaleDateString("id-ID", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        });

    }

    // Waktu dinding (jam server, sama seperti time()) sebagai milidetik, termasuk tanggalnya.
    // Dipakai sumbu x di daily.html, termasuk saat filter rentangnya lintas hari.
    function wallClockMs(value) {

        if (!value) return null;

        const d = new Date(value);

        return Date.UTC(
            d.getFullYear(),
            d.getMonth(),
            d.getDate(),
            d.getHours(),
            d.getMinutes(),
            d.getSeconds()
        );

    }

    function buildChart1(rows) {
        return {
            ts: rows.map(
                x => wallClockMs(x.datetime)
            ),
            timestamp: rows.map(
                x => time(x.datetime)
            ),
            p_v: rows.map(
                x => num(x.p_v)
            ),
            grid: rows.map(
                x => num(x.grid)
            ),
            load: rows.map(
                x => num(x.load)
            ),
            export_today: rows.map(
                x => num(x.export_today)
            )
        };
    }
    function buildChart2Daily(rows) {

        return {
            timestamp: rows.map(x =>
                new Date(x.datetime).toLocaleDateString(
                    "id-ID",
                    {
                        day: "2-digit",
                        month: "short"
                    }
                )
            ),

            datetime: rows.map(x =>
                time(x.datetime)
            ),

            p_v: rows.map(x =>
                num(x.pv_today)
            ),

            grid: rows.map(x =>
                num(x.grid)
            ),

            load: rows.map(x =>
                num(x.load)
            ),

            export_today: rows.map(x =>
                num(x.export_today)
            )
        };
    }

    // Filter grafik: rentang tanggal & jam bebas, "start" dan "end" berformat
    // datetime-local ("YYYY-MM-DDTHH:MM"), lintas hari juga boleh. Berbeda dari
    // tampilan realtime/default yang selalu dibatasi CHART_START - CHART_END.
    async function loadChartFilter(socket, filter) {
        const gagal = (message) =>
            socket.emit(
                "chart-filter-result",
                {
                    success: false,
                    message: message
                }
            );
        try {
            const { start, end } = filter || {};
            const polaDatetime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

            if(!start || !end){
                gagal("Tanggal & jam awal dan akhir wajib diisi");
                return;
            }
            if(!polaDatetime.test(start) || !polaDatetime.test(end)){
                gagal("Format tanggal & jam tidak valid");
                return;
            }
            if(start >= end){
                gagal("Tanggal & jam awal harus lebih awal dari tanggal & jam akhir");
                return;
            }

            console.log(
                "Chart Filter:",
                start,
                "-",
                end
            );
            const result = await pool.query(
                `
                SELECT
                    datetime,
                    p_v,
                    pv_today,
                    grid,
                    load,
                    export_today
                FROM data_power_realtime
                WHERE datetime >= $1::timestamp
                AND datetime <= $2::timestamp
                ORDER BY datetime ASC
                `,
                [start.replace("T", " ") + ":00", end.replace("T", " ") + ":00"]
            );
            const rows = result.rows;
            socket.emit(
                "chart-filter-result",
                {
                    success: true,
                    filter: {
                        start: start,
                        end: end
                    },
                    count: rows.length,
                    chart1: buildChart1(rows)
                }
            );
        } catch(err){
            console.error(
                "Chart filter error:",
                err
            );
            gagal("Gagal mengambil data chart");
        }
    }

    async function loadChart2MonthFilter(socket, filter) {

        try {

            const { month } = filter || {};

            if (!month) {

                socket.emit(
                    "chart2-filter-result",
                    {
                        success: false,
                        message: "Bulan belum dipilih"
                    }
                );

                return;
            }

            if (!/^\d{4}-\d{2}$/.test(month)) {

                socket.emit(
                    "chart2-filter-result",
                    {
                        success: false,
                        message: "Format bulan tidak valid"
                    }
                );

                return;
            }
            console.log(
                "Chart 2 Filter Month:",
                month
            );

            const result = await pool.query(
                `
                SELECT DISTINCT ON (DATE(datetime))

                    datetime,
                    pv_today,
                    grid,
                    load,
                    export_today

                FROM data_power_realtime

                WHERE datetime >= $1::date
                AND datetime < (
                        $1::date + INTERVAL '1 month'
                )

                ORDER BY
                    DATE(datetime) ASC,
                    datetime DESC
                `,
                [
                    month + "-01"
                ]
            );

            const rows = [
                ...result.rows
            ].sort(
                (a, b) =>
                    new Date(a.datetime) -
                    new Date(b.datetime)
            );


            socket.emit(
                "chart2-filter-result",
                {
                    success: true,

                    filter: {
                        month: month
                    },

                    count: rows.length,

                    chart2: {
                        daily: buildChart2Daily(rows)
                    }
                }
            );


        } catch (err) {

            console.error(
                "Chart 2 month filter error:",
                err
            );


            socket.emit(
                "chart2-filter-result",
                {
                    success: false,

                    message:
                        "Gagal mengambil data Chart 2"
                }
            );
        }
    }

    async function loadRealtime() {

        if (clientCount === 0) {
            return;
        }

        try {

            const [
                datayield,
                datacard,
                support,
                harian,
                realtime,
                monthly,
                yearly
            ] = await Promise.all([

                pool.query(`
                    SELECT
                        p_v,
                        load_today,
                        totalgridconsumptionenergy,
                        load_today,
                        pv_today

                    FROM data_power_realtime

                    ORDER BY datetime DESC

                    LIMIT 1 
                `),

                pool.query(`
                    SELECT
                        yield_harian,
                        yield_bulanan,
                        yield_tahunan,

                        tree_harian,
                        tree_bulanan,
                        tree_tahunan,
                        tree_total,

                        coal_harian,
                        coal_bulanan,
                        coal_tahunan,
                        coal_total,

                        co2_harian,
                        co2_bulanan,
                        co2_tahunan,
                        co2_total,

                        revenue_harian,
                        revenue_bulanan,
                        revenue_tahunan

                    FROM data_daily_recap

                    ORDER BY datetime DESC

                    LIMIT 1 
                `),

                pool.query(`
                    SELECT *
                    FROM data_support
                    ORDER BY last_data_update DESC
                    LIMIT 1
                `),

                pool.query(`
                    SELECT
                        datetime,
                        pv_today,
                        grid,
                        load,
                        export_today,
                        load_today

                    FROM data_power_realtime

                    ORDER BY datetime DESC

                    LIMIT 1
                `),

                pool.query(SQL_CHART_TODAY),

                pool.query(`
                    WITH data_with_interval AS (
                        SELECT
                            datetime,
                            pv_today,
                            grid,
                            load,
                            export_today,

                            LEAD(datetime) OVER (
                                ORDER BY datetime
                            ) AS next_datetime

                        FROM data_power_realtime
                    ),

                    daily_data AS (
                        SELECT
                            DATE(datetime) AS tanggal,

                            SUM(
                                COALESCE(pv_today, 0)
                                *
                                EXTRACT(
                                    EPOCH FROM (
                                        next_datetime - datetime
                                    )
                                ) / 3600
                            ) AS pv_kwh,

                            SUM(
                                COALESCE(grid, 0)
                                *
                                EXTRACT(
                                    EPOCH FROM (
                                        next_datetime - datetime
                                    )
                                ) / 3600
                            ) AS grid_kwh,

                            SUM(
                                COALESCE(load, 0)
                                *
                                EXTRACT(
                                    EPOCH FROM (
                                        next_datetime - datetime
                                    )
                                ) / 3600
                            ) AS load_kwh,

                            MAX(export_today) AS export_kwh

                        FROM data_with_interval

                        WHERE next_datetime IS NOT NULL

                        GROUP BY DATE(datetime)
                    ),

                    monthly_data AS (
                        SELECT
                            DATE_TRUNC(
                                'month',
                                tanggal
                            ) AS bulan_date,

                            SUM(pv_kwh) AS pv_kwh,

                            SUM(grid_kwh) AS grid_kwh,

                            SUM(load_kwh) AS load_kwh,

                            SUM(export_kwh) AS export_kwh

                        FROM daily_data

                        GROUP BY
                            DATE_TRUNC(
                                'month',
                                tanggal
                            )
                    )

                    SELECT

                        bulan_date,

                        EXTRACT(
                            MONTH FROM bulan_date
                        )::INT AS bulan,

                        TO_CHAR(
                            bulan_date,
                            'TMMonth YYYY'
                        ) AS nama_bulan,

                        ROUND(
                            pv_kwh::numeric,
                            2
                        ) AS pv_kwh,

                        ROUND(
                            grid_kwh::numeric,
                            2
                        ) AS grid_kwh,

                        ROUND(
                            load_kwh::numeric,
                            2
                        ) AS load_kwh,

                        ROUND(
                            export_kwh::numeric,
                            2
                        ) AS export_kwh

                    FROM monthly_data

                    ORDER BY
                        bulan_date ASC
                `),
                pool.query(`
                    WITH data_with_interval AS (
                        SELECT
                            datetime,
                            pv_today,
                            grid,
                            load,
                            export_today,

                            LEAD(datetime) OVER (
                                ORDER BY datetime
                            ) AS next_datetime

                        FROM data_power_realtime
                    ),

                    daily_data AS (
                        SELECT
                            DATE(datetime) AS tanggal,

                            SUM(
                                COALESCE(pv_today, 0)
                                *
                                EXTRACT(
                                    EPOCH FROM (
                                        next_datetime - datetime
                                    )
                                ) / 3600
                            ) AS pv_kwh,

                            SUM(
                                COALESCE(grid, 0)
                                *
                                EXTRACT(
                                    EPOCH FROM (
                                        next_datetime - datetime
                                    )
                                ) / 3600
                            ) AS grid_kwh,

                            SUM(
                                COALESCE(load, 0)
                                *
                                EXTRACT(
                                    EPOCH FROM (
                                        next_datetime - datetime
                                    )
                                ) / 3600
                            ) AS load_kwh,

                            MAX(export_today) AS export_kwh

                        FROM data_with_interval

                        WHERE next_datetime IS NOT NULL

                        GROUP BY DATE(datetime)
                    )

                    SELECT

                        EXTRACT(
                            YEAR FROM tanggal
                        )::INT AS tahun,

                        ROUND(
                            SUM(pv_kwh)::numeric,
                            2
                        ) AS pv_kwh,

                        ROUND(
                            SUM(grid_kwh)::numeric,
                            2
                        ) AS grid_kwh,

                        ROUND(
                            SUM(load_kwh)::numeric,
                            2
                        ) AS load_kwh,

                        ROUND(
                            SUM(export_kwh)::numeric,
                            2
                        ) AS export_kwh

                    FROM daily_data

                    GROUP BY
                        EXTRACT(
                            YEAR FROM tanggal
                        )

                    ORDER BY
                        tahun ASC
                `)

            ]);


            const yield = datayield.rows[0] || {};
            const kpi = datacard.rows[0] || {};
            const supportData = support.rows[0] || {};
            const harianData = harian.rows[0] || {};
            const currentUpdate = harianData.datetime
                ? String(harianData.datetime)
                : null;
            if (
                lastRealtime !== null &&
                currentUpdate === lastRealtime
            ) {
                return;
            }
            lastRealtime = currentUpdate;
            const realtimeRows =
                [...realtime.rows].reverse();

            const monthlyRows =
                [...monthly.rows]
                    .sort(
                        (a, b) =>
                            Number(a.bulan) -
                            Number(b.bulan)
                    );
            const yearlyRows =
                [...yearly.rows]
                    .sort(
                        (a, b) =>
                            Number(a.tahun) -
                            Number(b.tahun)
                    );

            cacheData = {
                dashboard: {

                    p_v:
                        num(yield.p_v),

                    pv_today:
                        num(yield.pv_today),

                    gridimport_today:
                        num(yield.totalgridconsumptionenergy),

                    load_today:
                        num(yield.load_today),

                    yield_harian: num(kpi.yield_harian),
                    yield_bulan: num(kpi.yield_bulanan),
                    yield_tahun: num(kpi.yield_tahunan),

                    hari_tree_saved:
                        num(kpi.tree_harian),

                    bulan_tree_saved:
                        num(kpi.tree_bulanan),

                    tahun_tree_saved:
                        num(kpi.tree_tahunan),
                        
                    total_tree_saved:
                        num(kpi.tree_total),


                    hari_coal_saved:
                        num(kpi.coal_harian),

                    bulan_coal_saved:
                        num(kpi.coal_bulanan),

                    tahun_coal_saved:
                        num(kpi.coal_tahunan),
                        
                    total_coal_saved:
                        num(kpi.coal_total),


                    hari_co2:
                        num(kpi.co2_harian),

                    bulan_co2:
                        num(kpi.co2_bulanan),

                    tahun_co2:
                        num(kpi.co2_tahunan),
                    total_co2:
                        num(kpi.co2_total),


                    total_revenue:
                        num(supportData.total_revenue),

                    hari_revenue:
                        num(kpi.revenue_harian),

                    bulan_revenue:
                        num(kpi.revenue_bulanan),

                    tahun_revenue:
                        num(kpi.revenue_tahunan),


                    operation_date:
                        String(
                            supportData.operation_date || ""
                        ),

                    capacity:
                        num(supportData.capacity),


                    pv:
                        num(yield.p_v),

                    exp_today:
                        num(yield.export_today),

                    selfuse_today:
                        num(yield.load_today),

                    grid_today:
                        num(
                            yield.totalgridconsumptionenergy
                        ),

                    current_import:
                        num(yield.gridimport_today),

                    current_home:
                        num(yield.load_today),

                    current_pv:
                        num(yield.p_v),


                    daily_yield:
                        num(kpi.yield_harian),

                    daily_export:
                        num(yield.export_today),

                    daily_selfuse:
                        num(yield.load_today)

                },
                chart1: buildChart1(realtimeRows),

                chart2: {

                    monthly: {

                        timestamp:
                            monthlyRows.map(
                                x => x.nama_bulan
                            ),

                        p_v:
                            monthlyRows.map(
                                x => num(x.pv_kwh)
                            ),

                        grid:
                            monthlyRows.map(
                                x => num(x.grid_kwh)
                            ),

                        load:
                            monthlyRows.map(
                                x => num(x.load_kwh)
                            ),

                        export_today:
                            monthlyRows.map(
                                x => num(x.export_kwh)
                            )
                    }
                },
                chart3: {
                    timestamp: yearlyRows.map(
                        x => String(x.tahun)
                    ),

                    p_v: yearlyRows.map(
                        x => num(x.pv_kwh)
                    ),

                    grid: yearlyRows.map(
                        x => num(x.grid_kwh)
                    ),

                    load: yearlyRows.map(
                        x => num(x.load_kwh)
                    ),

                    export_today: yearlyRows.map(
                        x => num(x.export_kwh)
                    )
                }
            };

            io.volatile.emit(
                "solar-data",
                cacheData
            );


        } catch (err) {

            console.error(
                "Socket loadRealtime error:",
                err
            );

        }

    }

    loadRealtime();
    setInterval(
        loadRealtime,
        3000
    );

    io.on("connection", (socket) => {
        clientCount++;
        console.log(
            "Client connected:",
            socket.id
        );

        if (cacheData) {
            socket.emit(
                "solar-data",
                cacheData
            );
        }

        socket.on(
            "chart-filter",
            async (filter) => {
                await loadChartFilter(
                    socket,
                    filter
                );
            }
        );
        socket.on(
            "chart2-filter-month",
            async (filter) => {

                await loadChart2MonthFilter(
                    socket,
                    filter
                );

            }
        );
        socket.on(
            "chart-reset",
            async () => {
                try {
                    const result = await pool.query(SQL_CHART_TODAY);
                    const rows =
                        [...result.rows].reverse();
                    socket.emit(
                        "chart-reset-result",
                        {
                            chart1: buildChart1(rows)
                        }
                    );
                } catch (err) {
                    console.error(
                        "Chart reset error:",
                        err
                    );
                }
            }
        );
        socket.on(
            "disconnect",
            () => {
                clientCount--;
                if(clientCount < 0){
                    clientCount = 0;
                }
                console.log(
                    "Client disconnected:",
                    socket.id
                );
            }
        );
    });
};
