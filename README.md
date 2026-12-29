# Los 30 de Tere 🎂

Juego de preguntas en directo (tipo Kahoot) para el cumpleaños de Tere.

- `/` portada y juego, un jugador por móvil
- `/admin` panel de Tere, con contraseña

## Cómo está montado

- **Web**: Vite + React, desplegada en Vercel. Sólo ficheros estáticos.
- **Datos y reglas**: Supabase. Todo (tiempo, puntos, contraseña) está en funciones de
  Postgres, en `supabase/migrations`. Las tablas están en un esquema privado: la web sólo
  puede llamar a esas funciones, y la solución no se envía a los móviles hasta que acaba el tiempo.
- **Directo**: cada pantalla pregunta el estado una vez por segundo. Si un móvil pierde la
  conexión o se recarga, vuelve solo al punto en el que está la partida.
- **Puntos**: acertar vale de 1000 (al instante) a 500 (en el último segundo). Fallar, 0.

## Puesta en marcha

1. Aplicar la migración de `supabase/migrations` en el proyecto de Supabase.
2. Poner la contraseña del panel desde el editor SQL (no se guarda en este repo):
   `select private.set_admin_password('...');`
3. Definir `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY` en Vercel (ver `.env.example`).

En local: copiar `.env.example` a `.env.local`, rellenarlo, y `npm install && npm run dev`.

## Ajustes

Segundos por pregunta: `update private.game set question_seconds = 30 where id = 1;`

Supabase pausa los proyectos gratuitos tras una semana sin uso; `api/despertar.js` lo evita
con una llamada diaria desde Vercel.
