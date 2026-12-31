const path = require('path');
const tsConfigPaths = require('tsconfig-paths');

// Resolve @/* imports inside compiled dist/src/* at production runtime (OS-independent).
tsConfigPaths.register({
  baseUrl: path.join(__dirname, '..', 'dist'),
  paths: {
    '@/*': ['src/*'],
  },
});
