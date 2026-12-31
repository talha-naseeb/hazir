import * as path from 'path';
import * as tsConfigPaths from 'tsconfig-paths';

// Resolve @/* imports at runtime in both compiled dist/src/* and ts-node src/*.
tsConfigPaths.register({
  baseUrl: path.resolve(__dirname, '..'),
  paths: {
    '@/*': ['*'],
  },
});
