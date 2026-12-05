/* Built-in composition. Metadata is supplied by the authoritative backend catalog. */
'use strict';
(() => {
  let catalog = window.WorkbenchFileTypeCatalog;
  // A running server can serve its older startup catalog with newer browser scripts.
  if (Array.isArray(catalog?.types)) {
    const types = catalog.types.map(type => type?.id === 'text' && type.capabilities?.projectPdfPairing === undefined
      ? { ...type, capabilities: { ...type.capabilities, projectPdfPairing: true } }
      : type);
    catalog = { ...catalog, types };
  }
  window.FileTypes.registry.install(catalog, {
    pdf: context => context.openPdf(),
    source: context => context.openSource(),
    text: context => context.openText(),
    image: context => context.openSession(options => new window.ImageWorkspace(options)),
  });
})();
