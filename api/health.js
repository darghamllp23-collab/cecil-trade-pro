'use strict';
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok: false, error: 'Method not allowed' }); }
  return res.status(200).json({ ok: true, service: 'cecil-trade-pro', api: 'ultimate-market-v1', timestamp: new Date().toISOString(), environment: process.env.VERCEL_ENV || 'unknown' });
};
