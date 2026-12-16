@echo off
:: Restart WhipMarks so it picks up a new version: closes the app, stops the
:: old Vite server, rebuilds the desktop app, then opens it again.
set "ROOT=D:\Claude Code\student-marker"
echo Closing WhipMarks...
powershell -NoProfile -Command "Get-Process app -ErrorAction SilentlyContinue | Where-Object { $_.Path -like *student-marker* } | ForEach-Object { $_.CloseMainWindow() | Out-Null }"
timeout /t 3 /nobreak >nul
echo Stopping the old Vite server...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }"
echo Rebuilding the desktop app (this can take a minute)...
set "PATH=C:\Program Files\nodejs;%USERPROFILE%\.cargo\bin;%PATH%"
pushd "%ROOT%\src-tauri"
cargo build
if errorlevel 1 ( echo. & echo Build failed. Leave this window open and send Claude the text above. & popd & pause & exit /b 1 )
popd
echo Starting WhipMarks...
call "%ROOT%\whipmarks-launch.cmd"
