@echo off
cd /d "%~dp0"
set PY=python
where py >nul 2>nul && set PY=py
start "" http://localhost:8000
%PY% -c "import http.server as h; H=h.SimpleHTTPRequestHandler; H.extensions_map['.js']='text/javascript'; h.test(HandlerClass=H, port=8000, bind='127.0.0.1')"
pause
