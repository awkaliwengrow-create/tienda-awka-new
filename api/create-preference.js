const { resolveCartItem, MAX_ITEMS } = require('./_lib/catalog');

const MERCADO_PAGO_API = 'https://api.mercadopago.com/checkout/preferences';
const REFERENCE_PATTERN = /^awka-\d{13}-\d{8,10}$/;

async function readJsonBody(req) {
    if (req.body && typeof req.body === 'object') {
        return req.body;
    }

    if (typeof req.body === 'string' && req.body.trim()) {
        return JSON.parse(req.body);
    }

    const chunks = [];
    for await (const chunk of req) {
        chunks.push(chunk);
    }

    const raw = Buffer.concat(chunks).toString('utf8');
    return raw ? JSON.parse(raw) : {};
}

module.exports = async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }

    const accessToken = process.env.MP_ACCESS_TOKEN;
    if (!accessToken) {
        res.status(500).json({ error: 'Missing Mercado Pago access token' });
        return;
    }

    try {
        const body = await readJsonBody(req);
        const rawItems = Array.isArray(body.items) ? body.items : [];
        const customer = body.customer && typeof body.customer === 'object' ? body.customer : {};

        if (rawItems.length === 0) {
            res.status(400).json({ error: 'Cart is empty' });
            return;
        }

        if (rawItems.length > MAX_ITEMS) {
            res.status(400).json({ error: 'Cart too large' });
            return;
        }

        // Precios y nombres SIEMPRE salen del catalogo del servidor, nunca del navegador.
        const items = [];
        for (const rawItem of rawItems) {
            const resolved = resolveCartItem(rawItem);
            if (resolved.error) {
                res.status(400).json({ error: 'Invalid cart', message: resolved.error });
                return;
            }
            items.push(resolved.item);
        }

        const totalAmount = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
        const phone = String(customer.phone || '').replace(/\D/g, '').slice(-10);
        const customerName = String(customer.name || '').trim().slice(0, 80);
        const reference = REFERENCE_PATTERN.test(String(body.reference || ''))
            ? body.reference
            : `awka-${Date.now()}-${phone}`;

        const siteUrl = process.env.SITE_URL || `https://${req.headers.host}`;
        const preferencePayload = {
            items: items.map((item) => ({
                id: String(item.id),
                title: item.size ? `${item.name} - ${item.size}` : item.name,
                quantity: item.quantity,
                unit_price: item.unitPrice,
                currency_id: 'ARS'
            })),
            back_urls: {
                success: `${siteUrl}/shop.html?payment=success&reference=${encodeURIComponent(reference)}`,
                pending: `${siteUrl}/shop.html?payment=pending&reference=${encodeURIComponent(reference)}`,
                failure: `${siteUrl}/shop.html?payment=failure&reference=${encodeURIComponent(reference)}`
            },
            auto_return: 'approved',
            statement_descriptor: 'AWKA LIWEN',
            external_reference: reference,
            metadata: {
                customer_name: customerName,
                customer_phone: phone,
                awka_total_amount: totalAmount
            }
        };

        // Mercado Pago avisa aca cuando el pago se aprueba (requiere https).
        if (siteUrl.startsWith('https://')) {
            preferencePayload.notification_url = `${siteUrl}/api/mp-webhook`;
        }

        const mpResponse = await fetch(MERCADO_PAGO_API, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(preferencePayload)
        });

        const data = await mpResponse.json();

        if (!mpResponse.ok) {
            res.status(mpResponse.status).json({
                error: 'Mercado Pago preference error',
                details: data
            });
            return;
        }

        res.status(200).json({
            id: data.id,
            init_point: data.init_point,
            sandbox_init_point: data.sandbox_init_point,
            reference,
            total_amount: totalAmount
        });
    } catch (error) {
        res.status(500).json({
            error: 'Preference creation failed',
            message: error.message
        });
    }
};
