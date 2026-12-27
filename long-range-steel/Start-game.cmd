@echo off
cd /d "%~dp0"
if not exist "node_modules\vite\bin\vite.js" (
  echo Dependencies are missing. Run npm ci in this folder first.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:5173/ in your browser. Keep this window open.
node "node_modules\vite\bin\vite.js" --host 127.0.0.1 --port 5173 --strictPort
pause
