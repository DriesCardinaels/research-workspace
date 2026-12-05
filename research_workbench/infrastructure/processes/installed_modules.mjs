import {readFileSync, realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve, sep} from 'node:path';

const root = realpathSync(fileURLToPath(new URL('../../../static/', import.meta.url)));

/** Read the installed classic scripts selected for a runtime in startup order.
 * @param {string} runtime Manifest runtime name supplied by the host.
 * @pre The installation contains modules.json and its declared scripts.
 * @post Only scripts inside the installation's static directory are returned.
 * @returns {{path:string, source:string}[]} Selected modules in manifest order.
 * @throws {Error} Invalid manifest, missing script or path outside the installation.
 */
export function installedModules(runtime) {
  const entries = JSON.parse(readFileSync(resolve(root, 'modules.json'), 'utf8'));
  return entries.filter(entry => entry.runtimes.includes(runtime)).map(({path}) => {
    if (!/^(?:[\w-]+\/)*[\w.-]+\.js$/.test(path)) throw new Error('Invalid installed script path');
    const file = realpathSync(resolve(root, path));
    if (!file.startsWith(root + sep)) throw new Error('Script outside installation');
    return {path, source: readFileSync(file, 'utf8')};
  });
}
