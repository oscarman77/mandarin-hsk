@echo off
cd /d "%~dp0"
echo.
echo  Mandarin HSK
echo  http://localhost:3000
echo.
echo  Starting the dev server. Keep this window open while you study.
echo.
start "" cmd /c "timeout /t 4 >nul && start http://localhost:3000"
fnm exec --using default -- cmd /c "npm run dev"
echo.
echo Server stopped.
pause
