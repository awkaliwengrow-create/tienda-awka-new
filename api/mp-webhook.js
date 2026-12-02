// Webhook de Mercado Pago: acredita la compra cuando el pago se aprueba,
// aunque el cliente nunca vuelva al sitio. Siempre re-consulta el pago a la API
// de Mercado Pago con nuestro token, asi que un aviso falso no acredita nada.
const { json } = require('./_lib/club');
const {
    REFERENCE_PATTERN,
    customerFromPayment,
    getPayment,
    isApproved
} = require('./_lib/mercadopago');
const { processAward } = require('./club-points-award');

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
        json(res, 200, { ok: true });
        return;
    }

    try {
        const query = req.query || {};
        let body = {};
        try {
            body = await readJsonBody(req);
        } catch (parseError) {
            body = {};
        }

        const type = query.type || query.topic || body.type || body.topic;
        const paymentId = query['data.id'] || (body.data && body.data.id) || query.id;

        if (type !== 'payment' || !paymentId) {
            json(res, 200, { ok: true, ignored: true });
            return;
        }

        const payment = await getPayment(paymentId);

        if (!isApproved(payment)) {
            json(res, 200, { ok: true, ignored: true, status: payment.status });
            return;
        }

        const reference = String(payment.external_reference || '');
        if (!REFERENCE_PATTERN.test(reference)) {
            json(res, 200, { ok: true, ignored: true, reason: 'unknown_reference' });
            return;
        }

        const customer = customerFromPayment(payment, reference);
        const totalAmount = Number(payment.transaction_amount) || 0;

        if (!customer.phone || customer.phone.length < 8 || totalAmount <= 0) {
            json(res, 200, { ok: true, ignored: true, reason: 'incomplete_data' });
            return;
        }

        const result = await processAward({
            phone: customer.phone,
            name: customer.name,
            reference,
            totalAmount
        });

        json(res, 200, { ok: true, awarded: Boolean(result.body && result.body.awarded) });
    } catch (error) {
        // 500 hace que Mercado Pago reintente el aviso mas tarde.
        console.error('mp-webhook failed', error.code || error.message);
        json(res, 500, { ok: false });
    }
};
