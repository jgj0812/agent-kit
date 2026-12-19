@echo off
rem agb - AI Gongbang (session gate) for PowerShell / cmd.
rem Runs %USERPROFILE%\.aigongbang\bin\agb with Git Bash (not WSL bash). "agb update" goes through ak.cmd (prerequisites).
setlocal
if /i "%~1"=="update" goto update
set "AK_BASH="
if defined AK_GIT_BASH if exist "%AK_GIT_BASH%" set "AK_BASH=%AK_GIT_BASH%"
if not defined AK_BASH if exist "%ProgramFiles%\Git\bin\bash.exe" set "AK_BASH=%ProgramFiles%\Git\bin\bash.exe"
if not defined AK_BASH if exist "%ProgramFiles(x86)%\Git\bin\bash.exe" set "AK_BASH=%ProgramFiles(x86)%\Git\bin\bash.exe"
if not defined AK_BASH if exist "%LOCALAPPDATA%\Programs\Git\bin\bash.exe" set "AK_BASH=%LOCALAPPDATA%\Programs\Git\bin\bash.exe"
if not defined AK_BASH (
  echo agb: Git Bash not found. Install Git for Windows or set AK_GIT_BASH. 1>&2
  exit /b 2
)
if not defined AGENT_KIT_HOME for %%I in ("%~dp0..") do set "AGENT_KIT_HOME=%%~fI"
set "PYTHONUTF8=1"
"%AK_BASH%" "%~dp0agb" %*
exit /b %ERRORLEVEL%

:update
call "%~dp0ak.cmd" %*
exit /b %ERRORLEVEL%
