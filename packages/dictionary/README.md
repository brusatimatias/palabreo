# @palabreo/dictionary

Pipeline offline que genera el diccionario y los tableros de Palabreo. **No se despliega**: se
ejecuta en local y carga los datos en la base indicada por `DATABASE_URL` (local o Neon).

```sh
pnpm dictionary:load-words    # descarga, expande, une y carga la tabla `words`
pnpm dictionary:build-boards  # genera la tabla `boards`
```

Los archivos descargados e intermedios van a `packages/dictionary/data/` (ignorado por git).

## Fuente y licencia

Las palabras provienen de los diccionarios Hunspell del proyecto **RLA-ES** (Recursos
Lingüísticos Abiertos del Español), https://github.com/sbosio/rla-es, una variante por país.

RLA-ES se distribuye bajo una triple licencia, a elección: **LGPL-3.0-or-later**,
**GPL-3.0-or-later** o **MPL-1.1**. Palabreo usa los datos derivados bajo esos términos; ver
también el archivo `NOTICE` en la raíz del repositorio.
