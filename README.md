# 5 LIVES

Juego de cartas web para 2 jugadores, listo para GitHub Pages.

## Desarrollo

```bash
npm install
npm run dev
npm test
npm run build
```

## Arquitectura

- `/src/engine/`: reglas puras en TypeScript, sin React.
- `/src/components/`: interfaz.
- `RULES.md`: referencia fija de reglas y jerarquía de resolución.

Más adelante se puede conectar un backend (por ejemplo Supabase Realtime) reutilizando el mismo motor: el cliente solo enviaría acciones y aplicaría el estado resultante.

## GitHub Pages

1. Sube el repositorio y activa Pages con origen **GitHub Actions**.
2. Cada `push` a `main` ejecuta tests, compila y publica.

`vite.config.ts` usa `base: './'` en local y `/${nombre-del-repo}/` en el workflow de Pages.

## Ilustraciones

Los PNG definitivos van en `/public/cards/`. Mientras no existan, se usan emojis provisionales.
