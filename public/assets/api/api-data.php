<?php
function safeNumber($value, $decimal = 1) {
    if ($value === null || $value === '' || !is_numeric($value)) {
        return null;
    }
    return round((float)$value, $decimal);
}
include 'connect-DB.php';
header('Content-Type: application/json');
$area = 'PT. Katolec Indonesia';

$sql = $dbh->prepare('SELECT * FROM "Table_SolarPanelAccumulation" WHERE "Area" = :area ORDER BY "Datetime" DESC LIMIT 1');
$sql->execute([':area' => $area]);

$total_co2 = $total_coal_saved = $Temp = [];
while ($row = $sql->fetch(PDO::FETCH_ASSOC)) {
    $total_co2[] = safeNumber(($row['TotalCO2'])/1000);
    $total_coal_saved[] = safeNumber(($row['TotalCoal'])/1000);
    $total_tree_saved[] = safeNumber(($row['TotalTree'])/1000);
    $yield_harian[] = safeNumber(($row['TotalEnergy'])/1000);
    $yield_tahun[] = safeNumber(($row['TotalEnergyYear'])/1000);
    $yield_bulan[] = safeNumber(($row['TotalEnergyMonth'])/1000);
    $irradiance[] = safeNumber($row['Irradiance']);
    $tempModule[] = safeNumber($row['TempModule']);
    $voltDC[] = safeNumber($row['VoltDC']);
    $voltAC[] = safeNumber($row['VoltAC']);
    $freq[] = safeNumber($row['Freq']);
    $invOnline[] = safeNumber($row['InvOnline']);
    $invTotal[] = safeNumber($row['InvTotal']);
}
echo json_encode([
    'total_co2' => $total_co2,
    'total_coal_saved' => $total_coal_saved,
    'total_tree_saved' => $total_tree_saved,
    'yield_harian' => $yield_harian,
    'yield_tahun' => $yield_tahun,
    'yield_bulan' => $yield_bulan,
    'irradiance' => $irradiance,
    'tempModule' => $tempModule,
    'voltDC' => $voltDC,
    'voltAC' => $voltAC,
    'freq' => $freq,
    'invOnline' => $invOnline,
    'invTotal' => $invTotal
]);
?>