# ================================================================
#  preparar.ps1  -  Ejecutar UNA VEZ en tu PC
#
#  Genera los 3 archivos para subir a Neocities:
#    * HogarGO.crx     (la extension empaquetada)
#    * update.xml      (manifiesto de actualizaciones)
#    * instalar.bat    (instalador para cada operador)
#
#  Requisitos: background.js y manifest.json en la misma carpeta
# ================================================================

$ErrorActionPreference = "Stop"
$SRC        = Split-Path -Parent $MyInvocation.MyCommand.Path
$BASE_URL   = "https://movistar.neocities.org"
$CRX_URL    = "$BASE_URL/HogarGO.crx"
$UPDATE_URL = "$BASE_URL/update.xml"
$CRX_PATH   = Join-Path $SRC "HogarGO.crx"

Write-Host ""
Write-Host "=== Preparar HogarGO Extension ===" -ForegroundColor Cyan
Write-Host ""

# Verificar archivos fuente
foreach ($f in @("background.js","manifest.json")) {
    if (-not (Test-Path "$SRC\$f")) {
        Write-Host "ERROR: Falta $f en la carpeta." -ForegroundColor Red
        Read-Host "Presiona ENTER para cerrar"
        exit 1
    }
}
Write-Host "Archivos fuente OK." -ForegroundColor Green

# Buscar Chrome o Edge
$browsers = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
)
$browser = $browsers | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) {
    Write-Host "ERROR: No se encontro Chrome ni Edge." -ForegroundColor Red
    Read-Host "Presiona ENTER para cerrar"
    exit 1
}
Write-Host "Usando: $browser" -ForegroundColor Gray

# Buscar .pem existente (cualquier nombre en la carpeta)
$pemPath = Get-ChildItem -Path $SRC -Filter "*.pem" | Select-Object -First 1 -ExpandProperty FullName
if ($pemPath) {
    Write-Host "Clave privada encontrada: $(Split-Path $pemPath -Leaf)" -ForegroundColor Gray
} else {
    Write-Host "No hay clave privada previa (se creara una nueva)." -ForegroundColor Gray
}

# Crear carpeta temporal limpia
$TMP = Join-Path $env:TEMP "HogarGO_pack"
if (Test-Path $TMP) { Remove-Item $TMP -Recurse -Force }
New-Item -ItemType Directory -Force -Path $TMP | Out-Null
Copy-Item "$SRC\background.js"  "$TMP\" -Force
Copy-Item "$SRC\manifest.json"  "$TMP\" -Force

# Cerrar browser si esta abierto
$procName = if ($browser -like "*msedge*") { "msedge" } else { "chrome" }
$wasOpen = $false
if (Get-Process $procName -ErrorAction SilentlyContinue) {
    Write-Host "Cerrando $procName temporalmente..." -ForegroundColor Yellow
    Stop-Process -Name $procName -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    $wasOpen = $true
}

# Empaquetar
Write-Host "Empaquetando extension..." -ForegroundColor Cyan
$packArgs = "--pack-extension=`"$TMP`""
if ($pemPath) { $packArgs += " --pack-extension-key=`"$pemPath`"" }
Start-Process $browser -ArgumentList $packArgs -Wait -WindowStyle Hidden
Start-Sleep -Seconds 3

# Buscar CRX generado (Chrome/Edge lo pone junto a la carpeta temp)
$genCrx = "$TMP.crx"
$genPem = "$TMP.pem"

if (-not (Test-Path $genCrx)) {
    Write-Host "ERROR: El navegador no genero el .crx." -ForegroundColor Red
    Write-Host "Revisa que Chrome/Edge pueda empaquetar extensiones." -ForegroundColor Yellow
    Read-Host "Presiona ENTER para cerrar"
    exit 1
}

Copy-Item $genCrx $CRX_PATH -Force
Write-Host "HogarGO.crx generado." -ForegroundColor Green

# Guardar nueva clave si no habia una
if (-not $pemPath -and (Test-Path $genPem)) {
    $newPem = Join-Path $SRC "HogarGO.pem"
    Copy-Item $genPem $newPem -Force
    Write-Host "Clave privada guardada como HogarGO.pem (no la pierdas)." -ForegroundColor Yellow
}

# Limpiar temporales
Remove-Item $TMP -Recurse -Force -ErrorAction SilentlyContinue
if (Test-Path $genCrx) { Remove-Item $genCrx -Force -ErrorAction SilentlyContinue }
if (Test-Path $genPem) { Remove-Item $genPem -Force -ErrorAction SilentlyContinue }

# Calcular Extension ID
function Get-ExtensionId([string]$crxPath) {
    $bytes  = [IO.File]::ReadAllBytes($crxPath)
    $magic  = [Text.Encoding]::ASCII.GetString($bytes, 0, 4)
    if ($magic -ne "Cr24") { throw "Formato CRX no reconocido (magic=$magic)" }
    $ver    = [BitConverter]::ToUInt32($bytes, 4)
    if ($ver -eq 2) {
        $pubLen = [BitConverter]::ToInt32($bytes, 8)
        $pubKey = $bytes[16..($pubLen + 15)]
    } elseif ($ver -eq 3) {
        # CRX3: header length en bytes 8-11
        $hdrLen = [BitConverter]::ToInt32($bytes, 8)
        # Buscar la clave publica dentro del header protobuf (tag 10002, field 2)
        # Metodo simplificado: tomar los primeros 294 bytes del payload como DER pubkey
        $payload = $bytes[(12 + $hdrLen)..$bytes.Length]
        $pubKey  = $payload[0..293]
    } else {
        throw "Version CRX desconocida: $ver"
    }
    $hash = [Security.Cryptography.SHA256]::Create().ComputeHash($pubKey)
    $c    = 'abcdefghijklmnop'
    return -join ($hash[0..15] | ForEach-Object { "$($c[$_ -shr 4])$($c[$_ -band 15])" })
}

try {
    $EXT_ID = Get-ExtensionId -crxPath $CRX_PATH
    Write-Host "ID de la extension: $EXT_ID" -ForegroundColor Cyan
} catch {
    Write-Host "AVISO: No se pudo calcular el ID automaticamente: $_" -ForegroundColor Yellow
    Write-Host "Abre chrome://extensions, activa modo desarrollador y copia el ID manualmente." -ForegroundColor Yellow
    $EXT_ID = Read-Host "Pega aqui el Extension ID"
}

# Generar update.xml
$updateXml  = "<?xml version='1.0' encoding='UTF-8'?>" + [Environment]::NewLine
$updateXml += "<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>" + [Environment]::NewLine
$updateXml += "  <app appid='" + $EXT_ID + "'>" + [Environment]::NewLine
$updateXml += "    <updatecheck codebase='" + $CRX_URL + "' version='1.0' />" + [Environment]::NewLine
$updateXml += "  </app>" + [Environment]::NewLine
$updateXml += "</gupdate>" + [Environment]::NewLine
[IO.File]::WriteAllText("$SRC\update.xml", $updateXml, [Text.Encoding]::UTF8)
Write-Host "update.xml generado." -ForegroundColor Green

# Generar instalar.bat
$bat  = "@echo off" + [Environment]::NewLine
$bat += ":: Instalador HogarGO Extension - Chrome y Edge" + [Environment]::NewLine
$bat += ":: Ejecutar como Administrador" + [Environment]::NewLine
$bat += "set EXT_ID=" + $EXT_ID + [Environment]::NewLine
$bat += "set UPDATE_URL=" + $UPDATE_URL + [Environment]::NewLine
$bat += "echo." + [Environment]::NewLine
$bat += "echo  Instalando extension Resumen Cliente - Hogar GO!" + [Environment]::NewLine
$bat += "echo  -----------------------------------------------" + [Environment]::NewLine
$bat += "echo  [1/2] Google Chrome..." + [Environment]::NewLine
$bat += 'reg add "HKLM\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist" /v 1 /t REG_SZ /d "%EXT_ID%;%UPDATE_URL%" /f >nul 2>&1' + [Environment]::NewLine
$bat += "if errorlevel 1 (echo       AVISO: ejecutar como Administrador) else (echo       OK)" + [Environment]::NewLine
$bat += "echo  [2/2] Microsoft Edge..." + [Environment]::NewLine
$bat += 'reg add "HKLM\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallForcelist" /v 1 /t REG_SZ /d "%EXT_ID%;%UPDATE_URL%" /f >nul 2>&1' + [Environment]::NewLine
$bat += "if errorlevel 1 (echo       AVISO: ejecutar como Administrador) else (echo       OK)" + [Environment]::NewLine
$bat += "echo." + [Environment]::NewLine
$bat += "echo  Listo. Cierra y vuelve a abrir Chrome o Edge." + [Environment]::NewLine
$bat += "echo  La extension se descargara e instalara automaticamente." + [Environment]::NewLine
$bat += "echo." + [Environment]::NewLine
$bat += "pause" + [Environment]::NewLine
[IO.File]::WriteAllText("$SRC\instalar.bat", $bat, [Text.Encoding]::ASCII)
Write-Host "instalar.bat generado." -ForegroundColor Green

# Reabrir browser si estaba abierto
if ($wasOpen) { Start-Process $browser }

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host "  LISTO. Sube estos 3 archivos a Neocities:" -ForegroundColor Green
Write-Host "    HogarGO.crx  /  update.xml  /  instalar.bat" -ForegroundColor Green
Write-Host "" -ForegroundColor Green
Write-Host "  Cada operador: descarga instalar.bat -> click derecho" -ForegroundColor Green
Write-Host "  -> Ejecutar como administrador. Listo." -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Write-Host ""
Read-Host "Presiona ENTER para cerrar"
