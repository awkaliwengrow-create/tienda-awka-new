// Genera api/_lib/catalog.generated.json a partir de js/products.js.
// El servidor usa este archivo como UNICA fuente de precios al crear un pago.
// Uso: node scripts/build-server-catalog.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function buildServerCatalog(products) {
  const catalog = {};
  products.forEach((product) => {
    catalog[String(product.id)] = {
      name: String(product.name || ''),
      sizes: (product.sizes || []).map((size) => ({
        size: String(size.size || ''),
        price: Number(size.price) || 0
      }))
    };
  });
  return catalog;
}

function loadProductsFromFile(filePath) {
  const source = `${fs.readFileSync(filePath, 'utf8')}\n;this.__products = products;`;
  const context = {};
  vm.runInNewContext(source, context);
  return context.__products;
}

if (require.main === module) {
  const products = loadProductsFromFile(path.join(ROOT, 'js', 'products.js'));
  const catalog = buildServerCatalog(products);
  const target = path.join(ROOT, 'api', '_lib', 'catalog.generated.json');
  fs.writeFileSync(target, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  const withoutPrice = Object.entries(catalog)
    .filter(([, p]) => p.sizes.some((s) => !(s.price > 0)))
    .map(([id]) => id);
  console.log(`Catalogo del servidor: ${Object.keys(catalog).length} productos -> ${target}`);
  if (withoutPrice.length) {
    console.log(`Atencion: productos con algun tamano sin precio (no se pueden comprar online): ${withoutPrice.join(', ')}`);
  }
}

module.exports = { buildServerCatalog, loadProductsFromFile };
