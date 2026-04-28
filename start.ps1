#!/usr/bin/env pwsh
Write-Host "Starting MarketIntel Bot..." -ForegroundColor Green
Write-Host ""

Write-Host "Starting backend server on port 8080..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd artifacts\api-server; pnpm run dev"

Start-Sleep -Seconds 5

Write-Host "Starting frontend on port 5173..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd artifacts\stock-chatbot; pnpm run dev"

Write-Host ""
Write-Host "Both servers are starting!" -ForegroundColor Green
Write-Host "Backend: http://localhost:8080" -ForegroundColor Cyan
Write-Host "Frontend: http://localhost:5173" -ForegroundColor Cyan
Write-Host ""
Write-Host "Press Ctrl+C to stop all servers when done." -ForegroundColor Gray
