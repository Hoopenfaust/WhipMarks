@echo off
:: Closes WhipMarks and opens it again. Opening WhipMarks updates it automatically,
:: so this is only needed when WhipMarks is already open when an update lands.
echo Closing WhipMarks...
powershell -NoProfile -Command "$p = Get-Process app -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*student-marker*' }; $p | ForEach-Object { $_.CloseMainWindow() | Out-Null }; $p | Wait-Process -Timeout 15 -ErrorAction SilentlyContinue"
start "" wscript.exe "D:\Claude Code\student-marker\whipmarks-launch.vbs"
