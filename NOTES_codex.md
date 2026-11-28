# Lorito · Módulo A

## Ejecutar las pruebas

Desde la raíz del repositorio, con Node.js 20 o posterior:

```sh
node --test tests/core
```

La entrada del directorio carga los archivos `*.test.js` con el runner nativo. El núcleo usa módulos ES2022 y no requiere instalar dependencias npm.

## Decisiones

- Los ajustes iniciales usan A1, cinco minutos, objetivo «conversar» e IA en modo `proxy`. El estado guardado se combina con los valores por defecto en cada carga. El evento genérico `state:changed` usa `key: "all"` para cambios sin un área específica.
- Los intentos con menos de 50 puntos cuentan para XP, tarjetas y racha. El registro de progreso empieza al obtener una estrella. Conserva la fecha de la primera aprobación y la mejor puntuación.
- `streak.extended` indica que se prolongó una racha existente. Comenzar una racha de un día devuelve `false`.
- Se recomienda la primera lección pendiente entre las unidades abiertas. La tercera se abre al elegir A2 o completar A1. Las tarjetas vencidas incluyen `cardId` para llamar a `review`.
- El cálculo de notas usa los tokens normalizados. Para mostrar una contracción o un número que se expandió, se reúnen sus tokens bajo la palabra original y se presenta el estado de menor acierto.
- Las tarjetas compartidas conservan los cuatro campos del contrato. Al importar se registra la hora local de recepción. La semana y la puntuación ayudan a descartar tarjetas anteriores sin marca de origen.
- El catálogo se precarga desde su JSON para mantener síncronas las compras. Las reglas mantienen el UID propietario de un código en una misma semana.

## Desviaciones y verificación

No se modificó `CONTRACTS.md`. Las 39 pruebas pasaron en Node.js 20.20.2 y 24.22.3. Chromium comprobó la carga de cursos, lecciones y tienda desde `/lorito/`, la compra con monedas y la calificación de una frase.

La clasificación local se probó sin Firebase. La ejecución en línea requiere configurar un proyecto con autenticación anónima y publicar `firebase/firestore.rules`. Quedó pendiente verificar el flujo con un proyecto activo.
