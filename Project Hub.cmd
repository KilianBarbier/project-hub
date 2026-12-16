@echo off
rem Lance Project Hub et ouvre le navigateur.
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist dist call npm run build
start "" http://127.0.0.1:4317
call npm start
