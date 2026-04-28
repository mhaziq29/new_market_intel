@echo off
echo Starting MarketIntel Bot...
echo.
echo Starting backend server on port 8080...
start "Backend" cmd /k "cd artifacts\api-server && pnpm run dev"
timeout /t 5 /nobreak >nul
echo Starting frontend on port 5173...
start "Frontend" cmd /k "cd artifacts\stock-chatbot && pnpm run dev"
echo.
echo Both servers are starting!
echo Backend: http://localhost:8080
echo Frontend: http://localhost:5173
echo.
echo Press any key to exit this window (servers will keep running)...
pause >nul
