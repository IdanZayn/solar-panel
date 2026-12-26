const pool = require("./db");

module.exports = function(io){
    function num(value){
        if(value === null || value === undefined || value === "" || isNaN(value)){
            return null;
        }
        return Number(value);
    }
    function time(v){
        if(!v) return "";
        return new Date(v).toLocaleTimeString("id-ID");
    }
    function date(v){
        if(!v) return "";
        return new Date(v).toLocaleDateString("id-ID",{
            day:"2-digit",
            month:"short",
            year:"numeric"
        });
    }
    let clientCount = 0;
    async function loadRealtime(){
        if(clientCount===0){
            return;
        }
        try{

            const [
                acc,
                support,
                harian,
                realtime,
                harian_monthly,
                donat,
                yieldData
            ] = await Promise.all([
                pool.query(`
                    SELECT

                    yield_harian,
                    yield_bulanan,
                    yield_tahunan,

                    tree_harian,
                    tree_bulanan,
                    tree_tahunan,

                    coal_harian,
                    coal_bulanan,
                    coal_tahunan,

                    co2_harian,
                    co2_bulanan,
                    co2_tahunan,

                    revenue_harian,
                    revenue_bulanan,
                    revenue_tahunan

                    FROM data_daily_recap

                    ORDER BY datetime DESC

                    LIMIT 1 OFFSET 1
                `),

                pool.query(`
                    SELECT *
                    FROM data_support
                    ORDER BY last_data_update DESC
                    LIMIT 1
                `),

                pool.query(`
                    SELECT *
                    FROM data_power_realtime
                    ORDER BY datetime DESC
                    LIMIT 1
                `),

                pool.query(`
                    SELECT *
                    FROM data_power_realtime
                    ORDER BY datetime DESC
                    LIMIT 260
                `),

                pool.query(`
                    SELECT DISTINCT ON (DATE(datetime)) *
                    FROM data_power_realtime
                    WHERE datetime >= CURRENT_DATE-INTERVAL '30 days'
                    ORDER BY DATE(datetime),datetime DESC
                `),

                pool.query(`
                    SELECT
                        export_today / NULLIF(load_today + export_today, 0) * 100 AS export_percent,
                        load_today / NULLIF(load_today + export_today, 0) * 100 AS load_percent
                    FROM data_power_realtime
                    ORDER BY datetime DESC
                    LIMIT 1;
                `),

                pool.query(`
                    SELECT DISTINCT ON (DATE(sp.timestamp)) sp.timestamp, 
                        sp.yield_harian, 
                        pr.export_today, 
                        pr.load_today 
                    FROM data_solar_panel_all sp 
                    LEFT JOIN data_power_realtime pr 
                    ON sp.timestamp = pr.datetime 
                    WHERE sp.timestamp >= CURRENT_DATE - INTERVAL '30 days' 
                    ORDER BY DATE(sp.timestamp), 
                    sp.timestamp DESC;
                `)
            ]);

            let cacheData = null;
            let lastRealtime = null;

            const kpi = acc.rows[0];
            const supportData = support.rows[0];
            const harianData = harian.rows[0];
            let lastUpdate = "";
            const currentUpdate = String(harianData.datetime);
                if(currentUpdate===lastUpdate){
                return;
            }

            lastUpdate=currentUpdate;
            const realtimeRows = [...realtime.rows].reverse();
            const monthlyRows = [...harian_monthly.rows].reverse();
            const donutRows = donat.rows;
            const yieldRows = [...yieldData.rows].reverse();

            function num(v) {
                const n = Number(v);
                return Number.isFinite(n)
                    ? n
                    : 0;
            }

            io.volatile.emit("solar-data",{

                dashboard:{
                    yield_harian:Number(kpi.yield_harian),
                    yield_bulan:Number(kpi.yield_bulanan),
                    yield_tahun:Number(kpi.yield_tahunan),
                    //support data
                    hari_tree_saved:Number(kpi.tree_harian),
                    bulan_tree_saved:Number(kpi.tree_bulanan),
                    tahun_tree_saved:Number(kpi.tree_tahunan),

                    hari_coal_saved:Number(kpi.coal_harian),
                    bulan_coal_saved:Number(kpi.coal_bulanan),
                    tahun_coal_saved:Number(kpi.coal_tahunan),

                    hari_co2:Number(kpi.co2_harian),
                    bulan_co2:Number(kpi.co2_bulanan),
                    tahun_co2:Number(kpi.co2_tahunan),

                    total_revenue:Number(supportData.total_revenue),
                    hari_revenue:Number(kpi.revenue_harian),
                    bulan_revenue:Number(kpi.revenue_bulanan),
                    tahun_revenue:Number(kpi.revenue_tahunan),

                    operation_date:String(supportData.operation_date),
                    capacity:Number(supportData.capacity),
                    //tabel harian detail
                    pv:Number(harianData.p_v),
                    exp_today:Number(harianData.export_today),
                    selfuse_today:Number(harianData.load_today),
                    grid_today:Number(harianData.totalgridconsumptionenergy),
                    //tabel data
                    transient_irradiance:Number(harianData.transient_irradiance),
                    //vis current data
                    current_import:Number(harianData.grid),
                    current_home:Number(harianData.load),
                    current_pv:Number(harianData.p_v),
                    power_inv:Number(harianData.p_v),
                    power_feed:Number(harianData.grid),
                    power_load:Number(harianData.load),
                    daily_yield:Number(kpi.yield_harian),
                    daily_export:Number(harianData.export_today),
                    daily_selfuse:Number(harianData.load_today)
                },

                chart1:{
                    timestamp:realtimeRows.map(x=>new Date(x.datetime).toLocaleTimeString("id-ID")),
                    p_v:realtimeRows.map(x=>num(x.p_v).toFixed(1)),
                    transient_irradiance:realtimeRows.map(x=>num(x.transient_irradiance).toFixed(1)),
                    grid:realtimeRows.map(x=>num(x.grid).toFixed(1)),
                    load:realtimeRows.map(x=>num(x.load).toFixed(1)),
                },
                chart2:{
                    timestamp:monthlyRows.map(x=>new Date(x.datetime).toLocaleDateString("id-ID",{day: 'numeric',month: 'long',year: 'numeric'})),
                    total_energy:monthlyRows.map(x=>num(x.grid)),
                    delivered_energy:monthlyRows.map(x=>num(x.grid))
                },
                chart3:{
                    timestamp:realtimeRows.map(x=>new Date(x.datetime).toLocaleTimeString("id-ID")),
                    p_v:realtimeRows.map(x=>num(x.p_v)),
                    grid:realtimeRows.map(x=>num(x.grid)),
                    load:realtimeRows.map(x=>num(x.load)),
                },
                chart4:{
                    export_percent:donutRows.map(x=>num(x.export_percent)),
                    load_percent:donutRows.map(x=>num(x.load_percent)),
                },
                chart5:{
                    timestamp:yieldRows.map(x=>new Date(x.timestamp).toLocaleDateString("id-ID",{day: 'numeric',month: 'long',year: 'numeric'})),
                    yield:yieldRows.map(x=>num(x.yield_harian).toFixed(1)),
                    export:yieldRows.map(x=>num(x.export_today).toFixed(1)),
                    selfuse:yieldRows.map(x=>num(x.load_today).toFixed(1)),
                }
            });
            

        }catch(err){
            console.log(err);
        }
    }
    loadRealtime();
    setInterval(loadRealtime,3000);

    io.on("connection",(socket)=>{

    clientCount++;

    console.log("Client Connected :",socket.id);

    socket.on("disconnect",()=>{

        clientCount--;

        console.log("Client Disconnect :",socket.id);

    });

});
}   