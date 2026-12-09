@echo off
rem LPI document map - LAN service on port 8742 (read-only index; writes only to ..\service_data)
cd /d "%~dp0server-map"
python -I serve.py --config "%~dp0server-map\config" >> "%~dp0service.log" 2>&1
