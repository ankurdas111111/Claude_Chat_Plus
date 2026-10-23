# Turn the de-minified 1.0.1 IIFE into an ES module so esbuild can bundle it with src/prep and src/tools.
import sys, os
p = os.path.expanduser('~/Documents/GitHub/claude-chat-plus/src/core/content.js')
L = open(p).read().split('\n')
assert L[0] == '(() => {' and L[-2] == '})();', (L[0], L[-2:])
open(p, 'w').write('\n'.join(['// Workspace core (de-bundled from v1.0.1). Bundled by esbuild with src/prep and src/tools.'] + L[1:-2] + ['']))
print('00_module applied')
