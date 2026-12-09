@echo off
rem Re-build the LPI document map index from the latest scan.
rem   %1 = folder with all_files.csv and "Content Scan\" (default: the folder above LPI_Document_Map)
set SCAN=%~1
if "%SCAN%"=="" set SCAN=%~dp0..\..
cd /d "%~dp0server-map"
python -I refresh.py --server-dir "%SCAN%" --out "%~dp0.." >> "%~dp0refresh.log" 2>&1
