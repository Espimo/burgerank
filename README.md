# Ranking Platform

MVP en español para publicar rankings ponderados desde el móvil. Demos ficticias de gastronomía, tecnología y futsal.

## Ejecutar

Con Node.js 22 o superior, `npm test` comprueba la puntuación y los empates. `npm run dev` sirve la aplicación en el puerto 3000. Vercel publica el directorio `public` según `vercel.json`.

## Datos y acceso

Las migraciones `supabase/ranking_platform.sql` y `supabase/operators.sql` crean un esquema privado `rp` y funciones RPC acotadas con prefijo `public.rp_`. Aplicar primero la migración principal y luego la de operadores en un destino nuevo. `public/config.js` contiene únicamente la URL y una clave publicable. Las sesiones y cuentas usan Supabase Auth.

Para dar de alta al propietario en otro entorno, registrar su email en `rp.operators` y guardar el hash SHA-256 de un código aleatorio de 32 bytes en `rp.invitations`. Los operadores crean y revocan invitaciones en el panel. El enlace se comparte manualmente, caduca a los siete días y se vincula al email de la cuenta. El servicio de email y las URLs permitidas los administra el propietario del proyecto Supabase. Si la confirmación abre el sitio predeterminado del proyecto compartido, el creador puede volver al panel e iniciar sesión con su email y contraseña para canjear el código.

El CRUD se limita al autor autenticado. Cada ficha conserva su copia pública mientras el autor trabaja en cambios privados. Los informes exportan conteos agregados por día y origen observable. Las vistas admiten repeticiones. La campaña de demostración usa cifras ficticias y los patrocinios reales se activan administrativamente sobre un ranking cuando haya un acuerdo. No hay pagos integrados.

Para migrar, crear el esquema en el destino y cambiar la configuración pública. Las tablas `rp.profiles` y `rp.rankings` dependen de la identidad de Supabase Auth. Migrar o reasignar identidades antes de importar perfiles y rankings. Mantener el proyecto compartido mientras se comprueba la nueva conexión.

Fotos de demostración de Unsplash. Los nombres, las valoraciones y las cifras de los ejemplos son ficticios.
