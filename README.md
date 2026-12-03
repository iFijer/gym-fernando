# Gym Fernando — Control Local de Clientes, Pagos e Ingresos

Aplicación web 100% local (sin necesidad de instalar servidores ni bases de datos) para administrar un gimnasio desde cualquier computadora.

## Funciones principales

- **Registro de Clientes (`Clientes`)**:
  - Nombre completo, edad, **fecha de cumpleaños** (calcula la edad automáticamente), teléfono, notas y **fotografía** (subir desde archivo o tomar directamente con la cámara web, con optimización automática).
  - Cálculo en tiempo real de los **días restantes de mensualidad** con barra de vigencia y estados (`Activo`, `Por vencer`, `Vencido`).
  - Vista en tarjetas o tabla, búsqueda instantánea y ficha individual con historial de pagos.
- **Avisos de Vencimiento (`Avisos`)**:
  - Lista automáticamente a todos los clientes cuya mensualidad vence en **7 días o menos** (configurable en *Ajustes*) y a los ya vencidos.
  - Botón directo **Registrar pago** en cada cliente: al confirmar el pago, renueva la mensualidad, suma el ingreso al mes correspondiente y **quita al cliente automáticamente del listado de avisos**.
- **Cumpleaños del Mes (`Cumpleaños`)**:
  - Muestra en orden cronológico todos los clientes que cumplen años en el mes actual (con selector para consultar cualquier mes), destaca a quienes cumplen hoy e incluye botón para copiar un saludo listo para enviar.
- **Ingresos Mensuales (`Ingresos Mensuales`)**:
  - Gráfica interactiva de barras por mes con línea de promedio mensual y selector de año.
  - Tabla de totales por mes con variación porcentual respecto al mes anterior.
  - Historial completo de pagos filtrable haciendo clic en cualquier mes.
- **Almacenamiento Local, Excel y Google Drive (`Excel y Respaldo`)**:
  - Todos los datos y fotografías se guardan automáticamente de forma local en tu navegador (*IndexedDB*).
  - **Descargar Excel (`.xlsx`)**: genera un libro real con 3 hojas (`Clientes`, `Pagos`, `Ingresos Mensuales`) listo para abrir en Microsoft Excel o subir a Google Sheets / Google Drive.
  - **Descargar respaldo completo (`.json`)**: descarga toda la base de datos **incluyendo fotografías** para restaurar el sistema completo en cualquier momento o en otra PC.
  - **Auto-guardado en carpeta de Google Drive**: usando Chrome o Edge, haz clic en *Vincular Excel* y elige una ruta dentro de tu carpeta de **Google Drive para escritorio** para que tu archivo `.xlsx` se actualice automáticamente después de cada cambio.

## Cómo usarlo localmente

1. Descarga o clona esta carpeta en tu computadora.
2. Haz doble clic en **`index.html`** para abrirlo en Google Chrome o Microsoft Edge.
3. Si deseas empezar desde cero (sin los clientes de demostración), haz clic en **Empezar en blanco** en la barra superior o desde *Ajustes*.
