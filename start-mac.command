#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null; then echo "Node.js غير مثبّت. نزّله من https://nodejs.org ثم شغّل الملف مرة ثانية."; open https://nodejs.org; read -r; exit 1; fi
[ -d node_modules ] || npm install --omit=dev
(sleep 4; open http://localhost:3000) &
npm start
