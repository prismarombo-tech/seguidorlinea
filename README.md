# PRISMA - Simulador realista de seguidor de línea V6

Esta versión funciona como laboratorio de calibración PID. La pista utiliza una cinta virtual angosta y la matriz QTR solo puede presentar uno o dos sensores activos sobre la línea al mismo tiempo. El robot incluye inercia, diferencias entre motores, retardo de sensores, zona muerta, batería, ruido y pérdida de adherencia.

## Pistas y resultados heredados de V5

El simulador ahora tiene **13 pistas**. Las tres nuevas son recorridos de resistencia mucho más largos:

- **Pista 11 · Maratón de horquillas:** aproximadamente 7.077 unidades de recorrido, con seis retornos y curvas de 180°.
- **Pista 12 · Espiral extrema:** aproximadamente 10.864 unidades, con vueltas progresivamente más cerradas y secciones físicamente cercanas.
- **Pista 13 · Gran final PRISMA:** aproximadamente 7.520 unidades, con un slalom vertical de horquillas sucesivas.

El cálculo de progreso usa una ventana secuencial. Esto evita que el robot avance artificialmente en el porcentaje cuando una parte futura de una pista larga queda cerca de la sección actual.

## Ventana de resultado al llegar

Al cruzar la meta aparece automáticamente una ventana con:

- Tiempo final.
- Aviso de nuevo récord o empate del récord.
- Puesto obtenido y número total de tiempos registrados.
- Confirmación de entrada al Top 5.
- Estabilidad sobre 100.
- Pérdidas de línea.
- Oscilaciones.
- Penalizaciones.
- Evaluación general del desempeño.
- Recomendación para el siguiente ajuste.

La evaluación puede ser **Excelente calibración**, **Muy buen resultado**, **Buen avance** o **Calibración en proceso**. La clasificación se guarda en línea cuando Netlify y Supabase están configurados; de lo contrario, se guarda en el dispositivo.

## Comportamiento pedagógico

- **Kp bajo:** respuesta tardía y apertura en las curvas.
- **Kp alto:** correcciones bruscas, zigzagueo y posible pérdida de línea.
- **Kd bajo:** el robot continúa oscilando después de cruzar el centro.
- **Kd excesivo:** el ruido y los saltos entre sensores generan movimientos nerviosos.
- **Ki alto:** acumulación de error y empuje prolongado hacia un lado.
- **Velocidad alta:** disminuye el tiempo disponible para reaccionar.
- **Corrección máxima baja:** el robot no alcanza a tomar curvas cerradas.

El perfil mecánico se conserva durante los intentos. Esto permite modificar una sola variable y comparar resultados bajo las mismas condiciones.

## Secuencia didáctica sugerida

1. Seleccionar **Robot escolar realista**.
2. Calibrar los sensores.
3. Comenzar con velocidad base baja.
4. Ajustar primero Kp.
5. Ajustar Kd para controlar el sobrepaso.
6. Utilizar Ki solo cuando exista un error persistente.
7. Aumentar la velocidad en pasos pequeños.
8. Probar las pistas 11, 12 y 13 únicamente después de estabilizar las pistas iniciales.

## Archivos

- `index.html`: interfaz principal y ventana de resultados.
- `styles.css`: diseño visual.
- `app.js`: 13 pistas, QTR, física, PID, calibración, obstáculos, diagnóstico y clasificación.
- `netlify/functions/`: funciones para récords globales y cálculo del puesto.
- `supabase.sql`: creación o actualización de la tabla hasta 13 pistas.
- `netlify.toml`: rutas y configuración de Netlify.

## Uso local

Abre `index.html`. Los récords se almacenarán localmente cuando no exista conexión con el servidor.

## Publicación en Netlify

Sube la carpeta completa a GitHub y conecta el repositorio con Netlify. Para récords globales configura:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Ejecuta nuevamente `supabase.sql` en el editor SQL de Supabase. El archivo modifica la restricción anterior para permitir las pistas 11, 12 y 13.


## Mejoras de la versión V6

- Pantalla de bienvenida con el mensaje **EQUIPO PRISMA** antes de entrar al laboratorio.
- Explicación visible debajo de cada valor configurable.
- Cada ayuda indica para qué sirve el parámetro y qué problema puede aparecer cuando se ajusta mal.
- Se conservan las 13 pistas, el realismo, los récords y la evaluación final de la versión anterior.
