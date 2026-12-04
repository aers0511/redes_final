# Diseño: UX/UI adaptable para NetSuite

## Intención

Reducir la sensación de saturación y hacer más fácil usar NetSuite en móvil y escritorio. El problema confirmado está en la fila de botones bajo “Bandeja de entrada”; el usuario pidió que la mejora se aplique de forma general a la interfaz, no solo a ese punto.

La aplicación ya tiene una identidad visual funcional —azul de acento, superficies claras/oscuras y tipografía del sistema—. La propuesta la conserva y mejora la jerarquía, el espacio y el comportamiento adaptable sin cambiar las tareas que ofrece el producto.

## Objetivos

- Hacer que las acciones principales sean fáciles de localizar y que las secundarias no ocupen espacio continuamente.
- Aplicar un ritmo consistente a cabeceras, búsquedas, barras de herramientas, listas y controles de las cuatro secciones.
- Mantener una experiencia coherente en los temas claro y oscuro.
- Mejorar el uso táctil y evitar desbordamientos horizontales accidentales en pantallas estrechas.
- Conservar todas las funciones y flujos existentes.

## Fuera de alcance

- Cambiar protocolos, reglas de negocio, servicios, API, persistencia o autenticación.
- Eliminar acciones o convertir controles con significado en iconos sin etiqueta accesible.
- Reemplazar la identidad visual, introducir un framework o añadir dependencias.
- Rediseñar el contenido de correos, archivos, conversaciones o registros.

## Alcance de interfaz

### Estructura compartida

- Mantener la navegación lateral de escritorio y la navegación inferior de móvil existente.
- Permitir contraer la navegación lateral de escritorio a iconos y expandirla para mostrar los nombres; la navegación inferior móvil permanece igual.
- En escritorio, anclar al fondo de la navegación el grupo de modo claro/oscuro, personalización y cierre de sesión; en móvil, conservarlo dentro de “Más” y mantenerlo abierto al cambiar de tema.
- Dar a las cabeceras un orden predecible: título y búsqueda primero; acciones relacionadas agrupadas después.
- Usar separaciones y tamaños de control consistentes en Correo, Drive, Chat y Logs.
- Permitir que las barras se adapten al ancho disponible sin comprimir etiquetas ni crear filas amontonadas.

### Correo

- Separar “Bandeja de entrada”, búsqueda y controles en grupos visuales claros.
- Mantener visibles el selector IMAP/POP3 y “Redactar”.
- Agrupar “Filtros”, “Actualizar”, “Contactos” y “Cuenta” en un menú “Otros”. El control “Otros” conserva su etiqueta visible; las cuatro acciones mantienen sus nombres al abrirlo.
- En escritorio, presentar la búsqueda y el grupo de controles con alineación y espacio suficientes; no extender los botones por toda la cabecera.
- En móvil, dejar título y “Redactar” en la primera fila, búsqueda a ancho completo y selector de protocolo junto a “Otros” en una fila compacta.
- Conservar la lista/lector de correo en escritorio y el comportamiento actual de lista y lectura en móvil.

### Drive, Chat y Logs

- Aplicar la misma jerarquía de título, búsqueda y acciones, ajustada a las tareas propias de cada sección.
- Conservar las acciones actuales y agruparlas solo cuando el ancho disponible no permita mostrarlas con comodidad.
- Mantener la ruta, la búsqueda, la carga/creación y los controles de lista/cuadrícula de Drive.
- Mantener la selección de conversaciones, las acciones de llamada y el compositor de Chat utilizables sin que los controles se solapen.
- Mantener filtros y acciones de Logs accesibles; las tablas pueden desplazarse dentro de su contenedor, pero no deben ensanchar toda la página.

## Dirección visual

Se mantiene la paleta y tipografía actuales:

| Token | Valor |
|---|---|
| Fondo | `#f4f5f8` |
| Superficie | `#ffffff` |
| Texto principal | `#1b1d22` |
| Texto secundario | `#6b7080` |
| Acento | `#3b6cf6` |
| Acción principal de peligro | `#d92d3f` |

El modo oscuro seguirá usando las variables ya definidas en `app.css`. Se conserva la familia tipográfica del sistema. La estructura se apoya en alineación, agrupación y espacio —no en tarjetas, sombras o decoración nuevas—. Los controles primarios se distinguen por el color de acento; las acciones de peligro conservan el color de peligro.

## Adaptación y accesibilidad

- Usar el breakpoint móvil existente como base y revisar anchos de 320, 390, 760, 1024 y 1440 px.
- Procurar áreas táctiles de al menos 44 × 44 px donde el diseño lo permita.
- Mantener nombres visibles en controles de acción y nombres accesibles equivalentes si se muestra solo un icono.
- Los menús agrupados deben poder abrirse y cerrarse con teclado, exponer su estado y conservar el foco de forma predecible.
- Mantener indicadores `:focus-visible`, contraste con ambos temas y la preferencia de movimiento reducido.
- Los desplazamientos horizontales deben limitarse a listas o tablas que realmente los necesiten.

## Criterios de aceptación

1. En los anchos indicados, ninguna vista genera desbordamiento horizontal de página ni controles superpuestos.
2. En Correo, la barra compacta muestra selector de protocolo, “Otros” y “Redactar”; las cuatro acciones agrupadas siguen accesibles y operativas.
3. Las herramientas de Drive, Chat y Logs mantienen sus acciones y pueden usarse en móvil sin solaparse ni requerir pulsaciones imprecisas.
4. El tema, la búsqueda, los diálogos existentes, la navegación y los flujos principales conservan su comportamiento.
5. Se puede navegar por controles y menús con teclado y entender sus etiquetas con tecnologías de asistencia.
6. La revisión visual cubre las cuatro secciones en móvil y escritorio, incluyendo temas claro y oscuro.
7. En escritorio, los controles de tema, personalización y cierre de sesión quedan al fondo de la barra lateral; en móvil siguen accesibles desde “Más”.
8. Cambiar entre tema claro y oscuro no oculta ni cierra el grupo de controles de navegación.
9. En escritorio, el menú lateral se puede contraer para dejar visibles solo iconos y expandir para recuperar las etiquetas; en móvil conserva la barra inferior actual.

## Decisiones para implementación

- Reutilizar HTML, CSS y JavaScript nativos y las variables y componentes existentes.
- Aplicar primero el patrón aprobado de Correo; extender después los ajustes compartidos a las demás vistas sin modificar su lógica.
- Ajustar tamaños y espacios a partir de las pantallas reales, sin crear un sistema de diseño separado.
- Si una vista requiere ocultar o cambiar de lugar una acción de forma que altere su descubribilidad, detenerse y pedir confirmación antes de hacerlo.
