// Verificacion de pagos directamente contra Mercado Pago (el navegador no es confiable).
const { normalizePhone } = require('./club');

const MP_API = 'https://api.mercadopago.com';

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function getToken() {
    const token = process.env.MP_ACCESS_TOKEN;
    if (!token) {
        const error = new Error('MP_NOT_CONFIGURED');
        error.code = 'MP_NOT_CONFIGURED';
        throw error;
    }
    return token;
}

async function mpGet(path) {
    const response = await fetch(`${MP_API}${path}`, {
        headers: { Authorization: `Bearer ${getToken()}` }
    });

    if (!response.ok) {
        const error = new Error(`MP_${response.status}`);
        error.code = `MP_${response.status}`;
        throw error;
    }

    return response.json();
}

function isApproved(payment) {
    return Boolean(payment) && payment.status === 'approved' && payment.currency_id === 'ARS';
}

function getPayment(paymentId) {
    return mpGet(`/v1/payments/${encodeURIComponent(paymentId)}`);
}

// Busca un pago aprobado para una referencia. Reintenta unos segundos porque
// Mercado Pago puede tardar en indexar el pago recien aprobado.
async function findApprovedPaymentByReference(reference, { attempts = 3, delayMs = 1500 } = {}) {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        const data = await mpGet(
            `/v1/payments/search?external_reference=${encodeURIComponent(reference)}&sort=date_created&criteria=desc&limit=10`
        );
        const approved = (data.results || []).find(isApproved);
        if (approved) {
            return approved;
        }
        if (attempt < attempts - 1) {
            await sleep(delayMs);
        }
    }
    return null;
}

// Datos del cliente: salen de lo que el SERVIDOR guardo al crear la preferencia.
function customerFromPayment(payment, reference) {
    const metadata = payment.metadata || {};
    const phoneFromReference = String(reference || '').split('-')[2] || '';
    return {
        phone: normalizePhone(metadata.customer_phone || phoneFromReference),
        name: String(metadata.customer_name || '').trim() || 'Cliente Awka'
    };
}

const REFERENCE_PATTERN = /^awka-\d{13}-\d{8,10}$/;

module.exports = {
    REFERENCE_PATTERN,
    customerFromPayment,
    findApprovedPaymentByReference,
    getPayment,
    isApproved
};
