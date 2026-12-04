@echo off
setlocal
title PZO - Launcher
cd /d "%~dp0"

set "PORT=8080"
set "TAG=r187"
set "CDN=https://cdn.jsdelivr.net/gh/mrdoob/three.js@%TAG%/examples"
set "RAW=https://raw.githubusercontent.com/mrdoob/three.js/%TAG%/examples"

echo.
echo  PZO - Project Zomboid Online Beta
echo  ----------------------------
echo  [1/3] Checking assets (downloads only what is missing)...

call :fetch models/gltf/Soldier.glb
call :fetch models/gltf/Michelle.glb
call :fetch models/json/suzanne_buffergeometry.json
call :fetch textures/floors/FloorsCheckerboard_S_Diffuse.jpg
call :fetch textures/floors/FloorsCheckerboard_S_Normal.jpg
call :fetch textures/equirectangular/lobe.hdr

if not exist "index.html" (
  echo.
  echo  index.html was not found. Keep RUN.bat in the same folder as index.html.
  pause
  exit /b 1
)

echo  [2/3] Starting the local server on http://localhost:%PORT%/ ...
start "PZO server (close this window to stop)" powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Port %PORT%
timeout /t 2 /nobreak >nul

echo  [3/3] Opening the showcase in your browser...
start "" "http://localhost:%PORT%/index.html"

echo.
echo  Running. Keep the server window open while you play.
echo  Requirements: Chrome, Edge, or another browser with WebGPU, and an internet connection.
echo.
pause
exit /b 0

rem ----------------------------------------------------------------------------
:fetch
set "REL=%~1"
set "DEST=assets\%REL:/=\%"
if exist "%DEST%" exit /b 0
for %%F in ("%DEST%") do if not exist "%%~dpF" mkdir "%%~dpF"
echo        downloading %REL%
curl.exe -L --fail --silent --show-error -o "%DEST%.part" "%CDN%/%REL%"
if errorlevel 1 curl.exe -L --fail --silent --show-error -o "%DEST%.part" "%RAW%/%REL%"
if errorlevel 1 (
  echo        FAILED: %REL%  - check your internet connection, then run RUN.bat again.
  if exist "%DEST%.part" del "%DEST%.part"
  exit /b 0
)
move /y "%DEST%.part" "%DEST%" >nul
exit /b 0
