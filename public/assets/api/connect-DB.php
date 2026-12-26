<?php
    $dbhost = '172.20.41.92'; $dbname = 'SolarPanel'; $dbuser = 'postgres'; $dbpass = 'postgres';
    try { $dbh = new PDO("pgsql:host=$dbhost;dbname=$dbname", $dbuser, $dbpass); $dbh->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION); }
    catch (PDOException $e) {}
?>