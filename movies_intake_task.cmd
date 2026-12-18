@echo off
set HTTPS_PROXY=http://127.0.0.1:7897
set HTTP_PROXY=http://127.0.0.1:7897
set PYTHONIOENCODING=utf-8
cd /d "%~dp0"
"E:\Python\Python313\python.exe" tools_movies_intake.py >> "%~dp0_data\intake.log" 2>&1
