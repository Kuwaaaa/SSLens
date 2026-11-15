import { resolve } from 'node:path';

// App-owned browser assets are independent of a selected project's docs folder.
// Compile once per Studio process on first use; failure is retryable after restart.
let bundle: Promise<Map<string, Blob>> | undefined;
export async function graphAsset(name: string): Promise<Blob | undefined> {
  if (!['canvas.js', 'canvas.css'].includes(name)) return undefined;
  if (!bundle) bundle = Bun.build({ entrypoints: [resolve(import.meta.dir, 'canvas.tsx')], target: 'browser', format: 'esm', minify: true, naming: 'canvas.[ext]', define: { 'process.env.NODE_ENV': '"production"' } }).then(result => {
    if (!result.success) throw new AggregateError(result.logs, 'Roadmap graph bundle failed');
    return new Map(result.outputs.map(output => [output.path.split(/[\\/]/).at(-1)!, output]));
  }).catch(error => { bundle = undefined; throw error; });
  return (await bundle).get(name);
}
