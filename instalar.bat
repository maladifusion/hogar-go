@echo off
:: Instalador HogarGO Extension - Chrome y Edge
:: Ejecutar como Administrador
set EXT_ID=dbgbkahekafppnbglmmmempaocldfjmg
set UPDATE_URL=https://movistar.neocities.org/update.xml
echo.
echo  Instalando extension Resumen Cliente - Hogar GO!
echo  -----------------------------------------------
echo  [1/2] Google Chrome...
reg add "HKLM\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist" /v 1 /t REG_SZ /d "%EXT_ID%;%UPDATE_URL%" /f >nul 2>&1
if errorlevel 1 (echo       AVISO: ejecutar como Administrador) else (echo       OK)
echo  [2/2] Microsoft Edge...
reg add "HKLM\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallForcelist" /v 1 /t REG_SZ /d "%EXT_ID%;%UPDATE_URL%" /f >nul 2>&1
if errorlevel 1 (echo       AVISO: ejecutar como Administrador) else (echo       OK)
echo.
echo  Listo. Cierra y vuelve a abrir Chrome o Edge.
echo  La extension se descargara e instalara automaticamente.
echo.
pause
