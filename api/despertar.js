// Supabase pausa los proyectos gratuitos tras una semana sin uso.
// Vercel llama aquí una vez al día (ver vercel.json) para que siga despierto.
export default async function handler(_req, res) {
  const r = await fetch(`${process.env.VITE_SUPABASE_URL}/rest/v1/rpc/get_home`, {
    method: 'POST',
    headers: { apikey: process.env.VITE_SUPABASE_KEY, 'content-type': 'application/json' },
    body: '{}',
  })
  res.status(r.ok ? 200 : 502).json({ ok: r.ok })
}
