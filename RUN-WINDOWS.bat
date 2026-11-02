@echo off
setlocal
cd /d "%~dp0"

echo ================================================
echo  Scrutiny Board Management System
echo  Made by Appranties
echo ================================================
echo.

if not exist ".env.local" (
  echo .env.local was not found.
  echo Creating it from .env.example now...
  copy ".env.example" ".env.local" >nul
  echo.
  echo Open .env.local and replace the example values with your Supabase URL and Publishable key.
  echo Save the file, then run RUN-WINDOWS.bat again.
  start notepad.exe "%~dp0.env.local"
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies. This may take a few minutes...
  call npm.cmd install
  if errorlevel 1 (
    echo.
    echo Dependency installation failed. Check your internet connection and Node.js installation.
    pause
    exit /b 1
  )
)

echo Starting local development server...
call npm.cmd run dev
pause
