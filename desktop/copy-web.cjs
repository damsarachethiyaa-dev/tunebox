/** Puts the finished website inside the desktop app */
const fs = require('fs');
const path = require('path');
const to = path.join(__dirname, 'web');
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, '..', 'dist'), to, { recursive: true });
console.log('Copied', fs.readdirSync(to).join(', '));
