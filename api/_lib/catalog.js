// Catalogo del servidor: unica fuente de verdad para precios y nombres al cobrar.
// El navegador solo envia id, indice de tamano y cantidad; nunca el precio.
const catalog = require('./catalog.generated.json');

const MAX_ITEMS = 40;
const MAX_QUANTITY = 50;

function resolveCartItem(raw) {
    const id = Number(raw && raw.id);
    const quantity = Number(raw && raw.quantity);
    const requestedSize = Number(raw && raw.sizeIndex);
    const sizeIndex = Number.isInteger(requestedSize) ? requestedSize : 0;

    if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
        return { error: 'Producto o cantidad invalidos.' };
    }

    const product = catalog[String(id)];
    if (!product) {
        return { error: `El producto ${id} ya no esta disponible.` };
    }

    const size = product.sizes[sizeIndex];
    if (!size || !(Number(size.price) > 0)) {
        return { error: `${product.name} no se puede comprar online. Consultanos por WhatsApp.` };
    }

    return {
        item: {
            id,
            sizeIndex,
            quantity,
            name: product.name,
            size: size.size,
            unitPrice: Number(size.price)
        }
    };
}

module.exports = { resolveCartItem, MAX_ITEMS, MAX_QUANTITY };
