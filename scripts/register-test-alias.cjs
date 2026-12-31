const Module = require('module');
const path = require('path');

const testDistRoot = path.join(__dirname, '..', '.test-dist');
const origResolveFilename = Module._resolveFilename;

// Rewrite @/* imports to compiled .test-dist/* when running raw Node tests.
Module._resolveFilename = function (request, parent, isMain, options) {
  if (typeof request === 'string' && request.startsWith('@/')) {
    return origResolveFilename.call(
      this,
      path.join(testDistRoot, request.slice(2)),
      parent,
      isMain,
      options,
    );
  }
  return origResolveFilename.call(this, request, parent, isMain, options);
};
