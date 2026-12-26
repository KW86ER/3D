Upload the CONTENTS of this folder, keeping the vendor folder, to any static web host with HTTPS.
Do not open index.html by double-clicking; it must be served.
Local test: python -m http.server 8000  then open http://localhost:8000
If the page loads but the form is empty on a Windows/IIS host, check that .js is served as text/javascript.
Model changes: replace door_template.scad. New/renamed parameters or slot sizes also need app.js updates.
