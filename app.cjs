'use strict';

import('./server/index.mjs').catch(error => {
  console.error('AccessHub startup failed:', error);
  process.exitCode = 1;
});
