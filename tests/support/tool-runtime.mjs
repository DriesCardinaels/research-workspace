import {readFileSync} from 'node:fs';
import {installedModules} from '../../research_workbench/infrastructure/processes/installed_modules.mjs';

const modules = installedModules('test');
const runtime = modules.map(module => module.source).join('\n;\n');

/** Compose built-in tools for fixtures that explicitly load toolbar.js.
 * @param {string} source Real core source. @pre Browser fixture is initialized.
 * @post Returned source places the supplied core at its declared manifest position.
 * @returns {string} Ordered fixture source. @throws None for valid inputs.
 */
export function withBuiltInTools(source) {
  return modules.map(module => module.path === 'toolbar.js' ? source : module.source).join('\n;\n');
}

/** Load the same required Tool runtime as index.html in isolated VM tests.
 * @param {string} source Module source. @pre VM supplies its DOM fixture.
 * @post Existing registries are retained; window/global bindings match a classic browser script.
 * @return {string} Executable source. @throws {Error} Runtime file read failure.
 */
export function withToolRuntime(source){return `if(typeof window==='undefined')globalThis.window=globalThis;\nif(!window.EditorTools){${runtime}\n}\nglobalThis.EditorTools=window.EditorTools;\n`+source;}

const panes=readFileSync(new URL('../../static/panes.js',import.meta.url),'utf8');
/** Load real pane and Tool modules in an isolated browser fixture.
 * @param {string} source Domain module. @pre Fixture implements native dialog DOM.
 * @post One shared pane registry exists. @return {string} Executable source. @throws {Error} Read failure.
 */
export function withPaneRuntime(source){return withToolRuntime(`if(!window.EditorPanes){${panes}\n}\n`+source);}
