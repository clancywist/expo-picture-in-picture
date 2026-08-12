#!/usr/bin/env node
// Usage : node tools/analyse-trace.js traces/trace-140203.log
const fs = require('fs');

const { analyse, formatReport } = require('./trace-analysis');

const path = process.argv[2];
if (!path) {
  console.error('usage : node tools/analyse-trace.js <fichier de trace>');
  process.exit(2);
}

console.log(formatReport(analyse(fs.readFileSync(path, 'utf8'))));
