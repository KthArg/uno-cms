# 24 — La fuente del panel va en el repositorio

> Escrita **antes** del código. Los casos de la sección 4 son la definición de "hecho".
>
> Cierra [#354](https://github.com/KthArg/uno-cms/issues/354).

## 1. El problema

`app/fuente.ts` usa `next/font/google`, que descarga la fuente **en cada construcción**. Si Google
contesta algo que no espera, el build se cae:

```
An error occurred in `next/font`.
TypeError: Cannot read properties of null (reading '1')
```

Ha pasado en CI y en un despliegue de Vercel. En una copia que se actualiza sola (#350) es peor: su
`main` ya está al día, el despliegue falla y nadie lo reintenta hasta el siguiente cambio.

**De dónde sale ese mensaje, leído en el código de Next 15.5.28.** El cargador de Google saca la
extensión del fichero con `/\.(woff|woff2|eot|ttf|otf)$/.exec(url)[1]`, y es el único sitio del
cargador que lee un `exec` sin comprobar que haya encontrado algo. O sea: Google dio una hoja de
estilos válida con una dirección de fuente que no acaba en una de esas extensiones. Reproducido
sirviéndole al build una hoja con `https://fonts.gstatic.com/l/font?kit=abc`: sale el mismo mensaje, en
esa línea. **La respuesta que dio Google aquellos días no se guardó**, así que eso sigue siendo una
deducción.

## 2. Qué se decide

- **`next/font/local`, con los woff2 en `app/fuentes/`.** Construir deja de depender de un tercero.
- **Los mismos dos ficheros que servía Google, byte a byte**: los que `next/font/google` dejó en
  `.next/static/media` en la última construcción con él. Son la misma fuente **variable** partida en
  dos juegos de caracteres, así que los cuatro pesos salen de un fichero y no de cuatro.
- **Los dos juegos se conservan, y no solo el latino.** El básico se descarga siempre; el ampliado
  (Ł, ő, ž…) solo si hay un carácter suyo en pantalla. Con `subsets: ['latin']` parecía que el
  segundo no estaba, pero ese ajuste solo decide cuál se **precarga**. Quitarlo cambiaría la letra a
  media palabra en un nombre polaco.
- **El rango de pesos se queda en 400–700**, aunque el fichero llegue a 900: es lo que había.
- **La licencia va al lado.** Schibsted Grotesk es OFL 1.1, que permite redistribuirla con software
  si la acompañan el copyright y la licencia. No declara nombre reservado, así que los ficheros
  recortados pueden seguir llamándose igual.

## 3. Fuera de alcance

- **La fuente de la landing.** Es de cada copia. Si una copia usa `next/font/google` en
  `components/site` o en `app/(site)`, su build vuelve a depender de Google, y se le dice en
  `DEVELOPER.md`; pero la guarda no mira ahí, porque un test del producto que se pone rojo por la web
  de una copia le para las actualizaciones (spec 23).
- **La CSP**, que no se toca: sigue sin `font-src` y la fuente sale de nuestro dominio.

## 4. Casos

| Caso    | Qué comprueba                                                                                                                                                        |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T-354-1 | Ningún fichero del producto importa `next/font/google`                                                                                                               |
| T-354-2 | Los ficheros que declara `app/fuente.ts` están en el repositorio y son woff2, y la licencia los acompaña                                                             |
| T-354-3 | En el navegador, el panel se pinta con Schibsted Grotesk, los cuatro pesos son cuatro anchos distintos y todo sale de nuestro dominio                                |
| T-354-4 | El juego ampliado no se descarga hasta que aparece un carácter suyo                                                                                                  |
| T-354-5 | `pnpm build` termina con `fonts.googleapis.com` y `fonts.gstatic.com` cortados. **A mano**, con el código anterior como control: con el mismo corte tiene que fallar |
| T-354-6 | Las capturas del panel y la CSP son iguales antes y después. **A mano**                                                                                              |
