@echo off
rem ak - agent-kit tool runner for PowerShell / cmd (Codex conductor on Windows).
rem Runs %USERPROFILE%\.aigongbang\bin\ak with Git Bash (not WSL bash).
setlocal
if /i "%~1"=="update" goto prerequisites
if /i "%~1"=="doctor" if "%~2"=="--prerequisites" goto prerequisites
rem Keep native commands usable when the agy terminal sandbox cannot launch Git Bash.
if /i "%AK_CONDUCTOR%"=="agy" (
  for %%T in (stats budget checkpoint dashboard recommend pack workflow evidence steps design-check) do if "%~1"=="%%T" goto native
)
set "AK_BASH="
if defined AK_GIT_BASH if exist "%AK_GIT_BASH%" set "AK_BASH=%AK_GIT_BASH%"
if not defined AK_BASH if exist "%ProgramFiles%\Git\bin\bash.exe" set "AK_BASH=%ProgramFiles%\Git\bin\bash.exe"
if not defined AK_BASH if exist "%ProgramFiles(x86)%\Git\bin\bash.exe" set "AK_BASH=%ProgramFiles(x86)%\Git\bin\bash.exe"
if not defined AK_BASH if exist "%LOCALAPPDATA%\Programs\Git\bin\bash.exe" set "AK_BASH=%LOCALAPPDATA%\Programs\Git\bin\bash.exe"
if not defined AK_BASH (
  echo ak: Git Bash not found. Install Git for Windows or set AK_GIT_BASH. 1>&2
  exit /b 2
)
rem kit folder from this file's location (works even when the sandbox user has a different profile folder)
if not defined AGENT_KIT_HOME for %%I in ("%~dp0..") do set "AGENT_KIT_HOME=%%~fI"
set "PYTHONUTF8=1"
"%AK_BASH%" "%~dp0ak" %*
exit /b %ERRORLEVEL%

:native
if not defined AGENT_KIT_HOME for %%I in ("%~dp0..") do set "AGENT_KIT_HOME=%%~fI"
node "%~dp0agy-native.js" %*
exit /b %ERRORLEVEL%

:prerequisites
if not exist "%~dp0bootstrap.ps1" (
  echo ak: Reinstall from the latest AIgongbang ZIP. 1>&2
  exit /b 2
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0bootstrap.ps1" %*
exit /b %ERRORLEVEL%
