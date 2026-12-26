# IndexNow

Después de cada deploy de producción, GitHub Actions avisa a Bing y al resto de motores IndexNow qué URLs públicas se agregaron o cambiaron.

## Clave

La clave es pública. Vive en `public/<clave>.txt` y en producción responde en:

`https://www.motoguia.com.ar/<clave>.txt`

El archivo contiene exactamente la clave, sin texto extra. `vercel.json` no redirige ese `.txt`.

## Disparo automático

El workflow `.github/workflows/indexnow.yml` corre cuando GitHub recibe `deployment_status` con `state == success` y environment `Production`. Toma el SHA desplegado por Vercel.

Compara ese commit con el deploy de producción anterior. Si no lo encuentra, usa el commit padre.

Mapea:

- `src/content/blog/*.md` → `/blog/{slug}/`
- `src/content/motorcycles/*.md` → `/motos/{marca}/{modelo}/`
- las páginas de blog y de fichas, si cambió la plantilla

Si cambian notas, también envía `/`, `/blog/`, el archivo paginado, las categorías y los sitemaps (`/sitemap-index.xml` y los que liste).

Antes de enviar, pide cada URL en producción:

- `200`: se envía
- redirect o `404`: se omite
- URL eliminada que ahora responde `301` o `308`: se envía, para que el motor vea el cambio

El POST va a `https://api.indexnow.org/indexnow` con `host`, `key`, `keyLocation` y `urlList`, en lotes de hasta 10 000. Un código que no sea 2xx queda como warning: el deploy no se toca.

## Envío manual

En GitHub: Actions → IndexNow → Run workflow.

- Con URLs: una por línea o separadas por coma.
- Sin URLs: detecta los cambios igual que un deploy.

En local, contra el sitio ya publicado:

```bash
node scripts/indexnow.mjs --urls "https://www.motoguia.com.ar/blog/"
node scripts/indexnow.mjs --dry-run
```

`--dry-run` lista las URLs y no llama a IndexNow.

## Cómo comprobarlo

1. Confirmar que `https://www.motoguia.com.ar/<clave>.txt` devuelve la clave como `text/plain`.
2. Correr el workflow a mano con una URL conocida.
3. En [Bing Webmaster Tools](https://www.bing.com/webmasters) abrir IndexNow y ver las URLs recibidas.

Un `200` o `202` de IndexNow indica que recibió el aviso, no que la URL ya esté indexada.
