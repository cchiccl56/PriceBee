@echo off
cd /d "%~dp0"
echo Please wait for PriceBee to finish saving in your browser.
choice /M "Stop the local PriceBee server"
if errorlevel 2 exit /b
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $exe=(Resolve-Path '.\.venv\Scripts\python.exe').Path; $expected=([char]34).ToString()+$exe+[char]34+' server.py'; $targets=Get-CimInstance Win32_Process -Filter 'Name=''python.exe''' | Where-Object { $_.CommandLine -eq $expected -or $_.CommandLine -eq ($expected+' --open') }; foreach ($proc in $targets) { if ($targets.ProcessId -contains $proc.ParentProcessId) { $handle=Get-Process -Id $proc.ProcessId; if ($handle.StartTime -eq $proc.CreationDate -or [math]::Abs(($handle.StartTime-$proc.CreationDate).TotalSeconds) -lt 0.01) { Stop-Process -InputObject $handle; Write-Host 'PriceBee stopped.'; exit 0 } } }; Write-Host 'No matching background PriceBee server found. If a PriceBee console is open, use Ctrl+C in that console.'"
pause
