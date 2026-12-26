<?php
function safeNumber($value) {
    if ($value === null) return null;
    if ($value === '') return null;
    if (is_string($value) && strtolower($value) === 'nan') return null;
    if (!is_numeric($value)) return null;
    return (float) $value;
}

include 'connect-DB.php';
header('Content-Type: application/json');

$area = 'PT. Katolec Indonesia';
$sql = $dbh->prepare('
    SELECT * 
    FROM "Table_SolarPanelRealTime" 
    WHERE "Area" = :area 
    ORDER BY "Datetime" DESC 
    LIMIT 10
');

$sql->execute([':area' => $area]);
$datetime = [];
$Temp = [];
$Radiant = [];
$LoadConsumptionTotal = [];
$Import = [];

while ($row = $sql->fetch(PDO::FETCH_ASSOC)) {

    $dt = new DateTime($row['Datetime']);
    $datetime[] = $dt->format('H:i:s');
    
    $Temp[] = safeNumber($row['Temp']);
    $Radiant[] = safeNumber($row['Radiant']);
    $LoadConsumptionTotal[] = safeNumber($row['LoadConsumptionTotal']);
    $Import[] = safeNumber($row['Import']);
}

echo json_encode([
    'times' => array_reverse($datetime),
    'temperature' => array_reverse($Temp),
    'irradiance' => array_reverse($Radiant),
    'total_energy' => array_reverse($LoadConsumptionTotal),
    'delivered_energy' => array_reverse($Import),
]);
?>