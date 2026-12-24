# Food Hub Feed

Aplicación web progresiva (PWA) de Food Hub.

## Archivos
- `index.html`: aplicación principal.
- `manifest.json`: metadatos de instalación PWA.
- `sw.js`: service worker y caché básica.
- `vercel.json`: reglas de rutas y cabeceras para Vercel.

## Publicar en Vercel
1. En Vercel, elige **Add New → Project**.
2. Importa el repositorio `jheimydfoodhub-stack/food-hub-feed`.
3. Framework Preset: **Other**.
4. Build Command y Output Directory: vacíos.
5. Pulsa **Deploy** y prueba la URL asignada.

## Backend
Antes de usar datos reales, verifica el proyecto Supabase y sus políticas RLS. Nunca publiques una clave `service_role` en el navegador; utiliza únicamente una clave publicable.

## Estado
Los archivos de configuración PWA y Vercel están en la raíz. La publicación no debe considerarse lista hasta subir y verificar el `index.html` completo y probar la aplicación en producción.
