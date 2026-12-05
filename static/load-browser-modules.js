/* Bootstrap the raw HTML shell when the HTTP host serves static files directly. */
'use strict';

/** Load the installed browser scripts in dependency order.
 * @pre The static shell is mounted and its same-origin module manifest is available.
 * @post The application starts, or the shell displays the resource that failed to load.
 * @returns {Promise<void>} Completion of the script load sequence.
 * @throws {Error} A missing shell element prevents startup error reporting.
 */
(async function loadBrowserModules() {
  try {
    const response = await fetch('/static/modules.json');
    if (!response.ok) throw new Error('Could not load the module manifest (HTTP ' + response.status + ').');
    for (const { path, runtimes } of await response.json()) {
      if (!runtimes.includes('browser')) continue;
      if (path !== '/api/file-types.js' && !/^(?:[\w-]+\/)*[\w.-]+\.js$/.test(path))
        throw new Error('Invalid browser module path.');
      const script = document.createElement('script');
      script.src = path === '/api/file-types.js' ? path : '/static/' + path;
      await new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = () => reject(new Error('Could not load ' + path + '.'));
        document.body.append(script);
      });
    }
  } catch (error) {
    document.getElementById('app').textContent = 'Research Workbench could not start. ' + error.message;
  }
})();
