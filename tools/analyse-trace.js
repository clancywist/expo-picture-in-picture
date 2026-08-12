#!/usr/bin/env node
const fs = require('fs');

const { analyse, formatReport } = require('./trace-analysis');

const path = process.argv[2];
if (!path) {
  console.error('usage : node tools/analyse-trace.js <fichier de trace>');
  process.exit(2);
}

console.log(formatReport(analyse(fs.readFileSync(path, 'utf8'))));
