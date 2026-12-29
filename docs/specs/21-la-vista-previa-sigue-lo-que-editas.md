# 21 — La vista previa enseña lo que estás editando

> Escrita **antes** del código. Los casos de la sección 5 son la definición de "hecho".
>
> Issue [#351](https://github.com/KthArg/uno-cms/issues/351). La decisión está en ADR-1500. Amplía la
> [spec 05](05-landing-preview.md) §3.4 y la [spec 08](08-vista-previa-remota.md) §4.6.

## 1. Qué está mal hoy

Al editar una sección, la vista previa de una web de fuera se abre por el principio de la página.
SPEC §6.1 paso 5 pide desplazarse a la sección editada, y eso solo se construyó en
`PreviewProvider`, o sea para la landing de este repositorio. El cliente de la web de fuera no lo
hace, y el comentario de `examples/web-remota` dice que sí.

Lo que sí existe se queda corto: se desplaza una vez al cargar, lleva al principio de la lista
aunque se edite el último elemento, y no contempla que algo salga en varios sitios.

## 2. Qué se quiere

**Lo que se edita es lo que se ve.** Y si sale en varios sitios de la página, un selector encima de
la vista previa para ir de uno a otro.

## 3. Contrato

### 3.1 Lo que marca la web

| Atributo                        | Obligatorio | Para qué                                                                                      |
| ------------------------------- | ----------- | --------------------------------------------------------------------------------------------- |
| `data-cms-key="hero"`           | Sí          | Dónde sale esa clave. Se puede **repetir**, y admite **varias claves** separadas por espacios |
| `data-cms-name="Pie de página"` | No          | Cómo se llama ese sitio en el selector                                                        |
| `data-cms-item="2"`             | No          | En una lista, qué elemento es: su posición en la lista que entregó el CMS, empezando por cero |

Una web que ya marca `data-cms-key` no tiene que cambiar nada.

Un **lugar** es un elemento marcado con la clave que se edita y que se está pintando. Uno que no se
pinta (la versión de móvil de algo, vista en escritorio) no cuenta. Uno dentro de otro con la misma
clave, tampoco: es el mismo sitio.

El nombre sale de `data-cms-name`, si no de `aria-label`, si no del primer encabezado, y si no el
panel dice «Parte 1», «Parte 2».

### 3.2 Cuándo se mueve, y cuándo no

- **Al encontrar el primer lugar**, tarde lo que tarde en aparecer.
- **Al escribir**, solo si no se ve **ninguno** de los lugares. Si alguno se ve, no se mueve nada:
  una página que salta a cada letra es peor que una quieta.
- **Al cambiar de tamaño** (Escritorio / Móvil), con la misma regla.
- **Si la página crece** sola mientras carga, igual, pero solo hasta que quien mira la toque.
- **Al elegir** otro lugar en el selector, siempre.

Nunca mientras alguien se desplaza a mano sin escribir. Y el movimiento es **solo del iframe**:
`scrollIntoView` en un iframe del mismo origen desplaza también la página de fuera, y movería el
formulario mientras se escribe.

### 3.3 Los mensajes

| Mensaje                                   | De → a         | Qué dice                                  |
| ----------------------------------------- | -------------- | ----------------------------------------- |
| `{ type: 'cms:places', nombres, actual }` | iframe → panel | En cuántos sitios sale, y en cuál se está |
| `{ type: 'cms:go-to', indice }`           | panel → iframe | Llévame a ese                             |

Con origen explícito y comprobado en los dos lados, como los demás. `cms:places` sustituye a
`cms:section-visible`, que se mandaba y nadie escuchaba.

Los nombres los escribe la web: se pintan como texto, recortados, y hay un máximo de lugares.

### 3.4 El selector

- Con dos lugares o más: un botón por lugar, con `aria-pressed`. Sigue a la página: si quien mira
  se desplaza a mano de un lugar a otro, el pulsado cambia.
- Con uno: nada.
- Con ninguno: una línea que lo dice. Le pasa al SEO, que no se ve en la página, y a una web que
  no ha marcado esa sección. Desde aquí no se distinguen, y el texto no finge que sí.

## 4. Fuera de alcance

**Lugares en otras páginas de la web.** La vista previa carga `PREVIEW_URL` y nada más; algo que
solo sale en `/blog` no se puede enseñar. Queda en `PENDIENTES.md`.

## 5. Casos de prueba

Los de §5.1 corren contra **las dos** implementaciones: la de este repositorio y el cliente remoto.

### 5.1 Encontrar y seguir

| ID       | Caso                                                                                 |
| -------- | ------------------------------------------------------------------------------------ |
| T-351-1  | Al cargar se desplaza a la sección que se edita, y no a otra                         |
| T-351-2  | Si la sección aparece más tarde, se desplaza entonces                                |
| T-351-3  | Al escribir con un lugar a la vista, no se mueve                                     |
| T-351-4  | Al escribir, o al cambiar de tamaño, sin ninguno a la vista, vuelve                  |
| T-351-5  | Desplazarse a mano sin escribir no devuelve a ningún sitio                           |
| T-351-6  | Varios lugares: se anuncian todos, con su nombre                                     |
| T-351-7  | `cms:go-to` lleva al que se pide; un índice que no existe se ignora                  |
| T-351-8  | `cms:go-to` de otro origen se ignora                                                 |
| T-351-9  | Un lugar que no se pinta no cuenta, y uno anidado en otro igual tampoco              |
| T-351-10 | `data-cms-key` con varias claves vale para cada una, y no para una que se le parezca |
| T-351-11 | Un elemento de lista lleva a su `data-cms-item`; sin esa marca, a la sección         |
| T-351-12 | Al pasar a mano de un lugar a otro, se anuncia el nuevo                              |
| T-351-13 | Al desconectar deja de seguir                                                        |

### 5.2 El selector

| ID       | Caso                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------- |
| T-351-14 | Con dos o más sale un botón por lugar; con uno, nada                                              |
| T-351-15 | Pulsar manda `cms:go-to` al origen de la vista previa, nunca a `*`                                |
| T-351-16 | Sin nombre dice «Parte N», y dos nombres iguales se distinguen                                    |
| T-351-17 | Un `cms:places` de otro origen o mal formado se ignora                                            |
| T-351-18 | Con ninguno lo dice; antes de saberlo, no dice nada                                               |
| T-351-20 | El iframe no carga hasta que el panel escucha: una web rápida decía `cms:ready` antes y se perdía |

### 5.3 En un navegador de verdad

| ID       | Caso                                                                                          |
| -------- | --------------------------------------------------------------------------------------------- |
| T-351-19 | Al abrir una pregunta, la vista previa la enseña y **la página del panel no se mueve**        |
| T-351-21 | La vista previa cabe en su columna: ni la web ni los botones de tamaño se salen de la ventana |
