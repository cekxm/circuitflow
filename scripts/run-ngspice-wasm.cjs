const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const netlistPath = process.argv[2];
if (!netlistPath) {
  console.error('Usage: node scripts/run-ngspice-wasm.cjs <netlist.cir>');
  process.exit(1);
}

const scriptPath = path.resolve('public/spice/ngspice.js');
const wasmPath = path.resolve('public/spice/ngspice.wasm');
const source = fs.readFileSync(scriptPath, 'utf8');
const netlist = fs.readFileSync(netlistPath, 'utf8');
const scriptDirectory = path.dirname(scriptPath);

const sandboxModule = { exports: {} };
const Module = {
  wasmBinary: fs.readFileSync(wasmPath),
  arguments: ['-b', 'input.cir'],
  print: line => console.log(line),
  printErr: line => console.error(line)
};

const sandbox = {
  Module,
  module: sandboxModule,
  exports: sandboxModule.exports,
  require: createRequire(scriptPath),
  __dirname: scriptDirectory,
  __filename: scriptPath,
  console,
  process,
  Buffer,
  WebAssembly,
  TextDecoder,
  TextEncoder,
  URL,
  setTimeout,
  clearTimeout,
  crypto: globalThis.crypto,
  performance: globalThis.performance
};

vm.createContext(sandbox);
vm.runInContext(
  `Module.preRun = [function () { FS.writeFile('input.cir', ${JSON.stringify(netlist)}); }];`,
  sandbox
);
try {
  vm.runInContext(source, sandbox, { filename: scriptPath });
} catch (error) {
  console.error('NGSPICE_WASM_ERROR:', error && error.message ? error.message : error);
  process.exitCode = 1;
}
