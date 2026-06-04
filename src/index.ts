#!/usr/bin/env node

import { startServer } from './server.js';

const args = process.argv.slice(2);
const useHttp = args.includes('--http');

startServer(useHttp ? 'http' : 'stdio').catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
