@echo off
rem Project Hub (Beta) - double-clic pour lancer. Aucune installation a faire a part Node.js.
title Project Hub
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js n'est pas installe sur cet ordinateur.
  echo  Installez la version "LTS" depuis https://nodejs.org puis relancez Project Hub.
  echo.
  start "" https://nodejs.org
  pause
  exit /b 1
)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=5)?0:1)"
if errorlevel 1 (
  echo.
  echo  Votre version de Node.js est trop ancienne : il faut la version 22.5 ou plus recente.
  echo  Installez la derniere version "LTS" depuis https://nodejs.org puis relancez Project Hub.
  echo.
  start "" https://nodejs.org
  pause
  exit /b 1
)

rem Deja lance ? On ouvre simplement le navigateur.
powershell -NoProfile -Command "try { Invoke-WebRequest http://127.0.0.1:4317/api/ai/ping -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }" >nul 2>nul
if not errorlevel 1 (
  echo  Project Hub est deja lance : ouverture du navigateur.
  start "" http://127.0.0.1:4317
  exit /b 0
)

if not exist node_modules (
  echo  Premier lancement : installation des composants ^(environ une minute^)...
  call npm install --no-audit --no-fund
  if errorlevel 1 ( echo. & echo  L'installation a echoue. Verifiez votre connexion internet. & pause & exit /b 1 )
)
if not exist dist\index.html (
  echo  Preparation de l'interface...
  call npm run build
  if errorlevel 1 ( echo. & echo  La preparation de l'interface a echoue. & pause & exit /b 1 )
)

echo.
echo  Project Hub tourne sur http://127.0.0.1:4317 - gardez cette fenetre ouverte, fermez-la pour arreter.
echo.
start "" http://127.0.0.1:4317
call npm start
echo.
echo  Project Hub s'est arrete.
pause
