export const config = { path: '/estado-ficha' };

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

export default async function statusPreview(request) {
  const url = new URL(request.url);
  const id = url.searchParams.get('p') || '';
  const fallback = new URL('/', url.origin);
  fallback.search = url.search;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    return Response.redirect(fallback, 302);
  }
  try {
    const read = async path => {
      const response = await fetch(new URL(path, url.origin));
      if (!response.ok) throw new Error('Missing site file');
      return response.text();
    };
    const [html, settingsFile] = await Promise.all([read('/index.html'), read('/config.js')]);
    const settings = JSON.parse(settingsFile.replace(/^\s*window\.OROGRIS_CONFIG\s*=\s*/, '').replace(/;\s*$/, ''));
    const api = new URL('/rest/v1/properties', settings.supabaseUrl);
    api.search = new URLSearchParams({ id: 'eq.' + id, status: 'neq.Borrador', select: 'title,price,photos', limit: '1' });
    const key = settings.supabaseAnonKey;
    const headers = { apikey: key };
    if (!key.startsWith('sb_')) headers.Authorization = 'Bearer ' + key;
    const response = await fetch(api, { headers, signal: AbortSignal.timeout(5000) });
    if (!response.ok) return Response.redirect(fallback, 302);
    const [property] = await response.json();
    if (!property) return Response.redirect(fallback, 302);
    const photos = typeof property.photos === 'string' ? JSON.parse(property.photos) : property.photos;
    const cover = Array.isArray(photos) && photos.find(photo => typeof photo === 'string' && /^(https?:|data:image\/)/i.test(photo));
    const image = /^https:\/\//i.test(cover || '') ? new URL(cover).href : new URL('/orogris-emblema.png', url.origin).href;
    const title = property.title || 'Ficha de propiedad';
    const description = property.price > 0
      ? new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(property.price) + ' COP · Ver ficha completa'
      : 'Ver ficha completa con fotografías';
    const tags = { 'og:title': title, 'og:description': description, 'og:image': image, 'og:url': url.href };
    let page = html.replace(/<meta property="(og:title|og:description|og:image|og:url)" content="[^"]*">/g,
      (_, key) => '<meta property="' + key + '" content="' + escapeHtml(tags[key]) + '">');
    page = page.replace('<title>OROGRIS | Mi inmobiliaria</title>', () => '<title>' + escapeHtml(title) + ' | OROGRIS</title>');
    return new Response(page, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
  } catch {
    return Response.redirect(fallback, 302);
  }
}
