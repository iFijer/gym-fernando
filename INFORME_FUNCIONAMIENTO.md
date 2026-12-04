# Informe de Funcionamiento — Sistema de Gestión Gym Fernando

> **URL de acceso:** https://ifijer.github.io/gym-fernando/  
> **Modalidad:** Aplicación web de uso local (sin rentas mensuales ni servidores externos)  
> **Navegadores recomendados:** Google Chrome, Microsoft Edge u Opera (en computadora)

---

## 1. Descripción General

**Gym Fernando** es un sistema administrativo diseñado para controlar de forma sencilla y rápida las operaciones diarias de un gimnasio: **registro de clientes, cobros, saldos pendientes, avisos de vencimiento por WhatsApp, cumpleaños e ingresos mensuales**.

Toda la información se resguarda directamente en el equipo del negocio mediante un **archivo de Excel (`.xlsx`) vinculado**, que puede guardarse en una carpeta local o dentro de **Google Drive / OneDrive** para respaldo automático en la nube.

```mermaid
flowchart LR
    A["Vincular archivo Excel (.xlsx)"] --> B["Registrar clientes y planes"]
    B --> C["Cobros, abonos y comprobantes"]
    C --> D["Avisos y recordatorios WhatsApp"]
    C --> E["Ingresos mensuales y gráficas"]
    B --> F["Cumpleaños del mes y anuales"]
    C -. "Auto-guardado automático" .-> A
```

---

## 2. Paso Inicial Obligatorio: Vinculación de Archivo Excel (`.xlsx`)

Para proteger la información y evitar registros perdidos, **el sistema no genera ni guarda ningún dato hasta que exista un archivo Excel vinculado**.

### Cómo funciona
- **Crear y vincular Excel:** Crea un archivo `.xlsx` nuevo en la ubicación que elija (por ejemplo, en el Escritorio o dentro de la carpeta de Google Drive).
- **Abrir Excel existente:** Permite abrir un archivo `.xlsx` generado previamente por el sistema; al abrirlo en otra computadora o navegador, **importa automáticamente los clientes y pagos registrados** antes de sincronizar.
- **Vínculo persistente:** El sistema recuerda el archivo vinculado aunque se recargue la página. Si el navegador solicita confirmación de seguridad tras actualizar, basta con hacer **1 clic en "Activar sincronización"** sin tener que volver a buscar el archivo.

### Contenido del Excel generado automáticamente
Cada vez que se registra un cliente, pago, abono o ajuste, el archivo `.xlsx` se actualiza con **3 hojas organizadas**:
1. **Clientes:** Datos personales, plan, estado, días restantes, vencimiento, mensualidad, saldo pendiente y notas.
2. **Pagos:** Historial completo con folio, fecha, cliente, concepto, método de pago, monto y total acumulado.
3. **Ingresos Mensuales:** Resumen agrupado por año y mes con cantidad de pagos, clientes únicos e ingresos totales.

---

## 3. Módulo de Clientes

Es la pantalla principal para administrar el padrón de miembros del gimnasio.

### Indicadores superiores
Muestra en tiempo real:
- **Total de clientes** registrados.
- **Al corriente** (más de 7 días vigentes).
- **Por vencer / Vencidos** (desglosados).
- **Saldos por cobrar** (monto total de adeudos pendientes y cuántos clientes tienen saldo).

### Registro y edición de clientes (`+ Nuevo cliente`)
Permite capturar:
- **Fotografía del cliente:** Subiendo una imagen desde la computadora o tomándola al instante con la cámara web.
- **Datos personales:** Nombre completo, fecha de cumpleaños (calcula la edad automáticamente), edad, teléfono y notas.
- **Plan de membresía:** Permite elegir entre **8 planes flexibles**:
  - *Visita diaria (1 día), Semana (7 días), Quincena (15 días), Mensualidad (1 mes), Estudiante (1 mes), Trimestre (3 meses), Semestre (6 meses) y Anualidad (12 meses)*.
  - Al seleccionar un plan se cargan automáticamente su precio y su fecha de vencimiento.
- **Pago inicial y alerta automática de adeudo:** Si el cliente paga hoy menos del monto del plan, el sistema muestra una **alerta inmediata de adeudo** y guarda la diferencia como saldo pendiente.
- **Protección contra cierre accidental:** Si ya se llenó algún campo y se hace clic fuera de la ventana por error, el sistema pregunta si desea **continuar llenando** o **cerrar sin guardar**.

### Búsqueda, filtros y vistas
- **Buscador instantáneo** por nombre o teléfono.
- **Filtros por estado:** `Todos`, `Activos`, `Por vencer`, `Vencidos` y `Con saldo`.
- **Filtro `Por membresía`:** Lista desplegable con todos los planes y el número de clientes en cada uno.
- **Vista de Tarjetas o Tabla:** Las tarjetas muestran barra de progreso con días restantes, saldo pendiente (si existe) y resaltan en **azul fuerte** al cliente que cumple años ese día.
- **Ficha completa (`Ver ficha`):** Muestra resumen del cliente, estado, saldo, historial de pagos y accesos directos para editar, abonar, cobrar o reimprimir comprobantes.

---

## 4. Módulo de Pagos, Saldos Pendientes y Comprobantes

### Cobro y abonos (`Registrar pago` / `Liquidar o Abonar`)
Desde cualquier cliente o desde la pestaña Avisos se pueden realizar dos operaciones:
1. **Renovar / Cobrar plan:** Permite cobrar cualquier plan de forma completa o parcial (si paga una parte, el resto se suma automáticamente a su saldo pendiente). Antes de confirmar, muestra la **nueva fecha de vencimiento** y el **saldo resultante**.
2. **Abonar / Liquidar saldo pendiente:** Cuando el cliente tiene un adeudo previo, permite registrar un abono parcial o liquidar el total sin alterar su vigencia actual.

### Comprobante de pago
Al confirmar cualquier pago o abono se genera automáticamente un **Comprobante de pago** con logotipo del gimnasio, folio único, fecha, cliente, concepto, método de pago (*Efectivo, Transferencia o Tarjeta*), nueva vigencia y saldo pendiente. Desde ahí se puede:
- **Imprimir o guardar en PDF.**
- **Descargar como imagen (`.png`)** lista para enviar.
- **Copiar texto** formateado para pegar directo en WhatsApp.
- Reimprimir cualquier comprobante anterior desde la ficha del cliente o desde **Ingresos Mensuales**.

---

## 5. Módulo de Avisos de Vencimiento y WhatsApp

Concentra automáticamente a todos los clientes cuya membresía vence en **7 días o menos** (plazo editable en Ajustes) o que ya vencieron.

### Funciones principales
- **Contadores claros:** Próximos a vencer vs. ya vencidos.
- **Filtros:** `Todos los avisos`, `Vencen en 0–7 días` y `Ya vencidos`.
- **Recordatorio de pago por WhatsApp en 1 clic:**
  - Al presionar el botón verde **`WhatsApp`**, se abre directamente el chat del cliente en WhatsApp con un mensaje personalizado ya redactado (incluye nombre del cliente, nombre del gimnasio, plan, fecha de vencimiento, monto y adeudo pendiente si aplica). Solo se presiona **Enviar** en WhatsApp.
  - Una vez enviado, el cliente queda marcado con la etiqueta **`✓ Avisado hoy`** para evitar mensajes duplicados.
  - También aparece un botón rápido de WhatsApp en las tarjetas de clientes por vencer o vencidos en el módulo **Clientes**.
- **Cobro inmediato (`Registrar pago`):** Al registrar el pago del cliente, su membresía se renueva, se suma el ingreso y desaparece automáticamente de la lista de avisos.

---

## 6. Módulo de Cumpleaños

Facilita la fidelización y atención en recepción recordando los cumpleaños de los clientes.

### Funciones principales
- **Dos modos de visualización:**
  - **`Por mes`:** Permite consultar el mes actual o navegar a cualquier mes del año.
  - **`Todos los cumpleaños`:** Muestra el listado completo ordenado de enero a diciembre y agrupado por mes.
- **Destaque del cumpleañero del día:** Quien cumple años **hoy** se resalta en un **recuadro azul fuerte** con la insignia `🎉 ¡Hoy es su cumpleaños!`.
- **Felicitación rápida (`Copiar saludo`):** Copia un mensaje de cumpleaños personalizado con el nombre del cliente y el nombre del gimnasio listo para enviar.

---

## 7. Módulo de Ingresos Mensuales

Ofrece visibilidad financiera completa de los pagos y abonos recibidos.

### Funciones principales
- **Indicadores clave:** Ingresos del mes seleccionado, Total del año, Promedio mensual y Mejor mes del año.
- **Selector de año:** Permite consultar y comparar años anteriores.
- **Gráfica interactiva de barras:** Visualiza los ingresos mes a mes; al hacer clic sobre cualquier barra se filtra el historial para ver únicamente los pagos de ese mes.
- **Tabla de desglose mensual:** Muestra cantidad de pagos, ingresos totales y porcentaje de variación respecto al mes anterior.
- **Historial de pagos:** Permite consultar cada movimiento, **ver/reimprimir su comprobante**, eliminar registros erróneos y **exportar a Excel (`.xlsx`)**.

---

## 8. Módulo de Excel y Respaldo

Centraliza la seguridad y portabilidad de la información:
- **Sincronización con Excel (`.xlsx`):** Crear nuevo archivo, abrir uno existente, reactivar permiso o desvincular.
- **Descarga manual de Excel (`.xlsx`):** Genera una copia descargable en cualquier momento.
- **Respaldo completo (`.json`):** Descarga un archivo con **todo** el sistema (clientes, pagos, precios, logotipo y fotografías).
- **Restaurar respaldo (`.json`):** Permite cargar ese respaldo completo en otra computadora o navegador en segundos.

---

## 9. Módulo de Ajustes del Gimnasio

Permite adaptar el sistema a la identidad y reglas del negocio:
- **Logotipo del gimnasio:** Carga de imagen (PNG, JPG o WebP) que aparece en el menú lateral, la pestaña del navegador y los comprobantes de pago.
- **Datos generales:** Nombre del gimnasio, mensualidad predeterminada, días de anticipación para avisos, símbolo de moneda y **Lada / código de país para WhatsApp** (por defecto `52` para México).
- **Precios de los 8 planes flexibles:** Editables en cualquier momento.
- **Reinicio de datos:** Opciones para cargar datos de prueba o limpiar el sistema por completo.

---

## 10. Rutina Diaria Recomendada en Recepción

1. **Al abrir el turno:** Verificar que en la parte inferior izquierda aparezca el punto azul de **Excel vinculado** (si aparece la barra azul tras recargar, hacer 1 clic en **Activar sincronización**).
2. **Revisar `Avisos`:** Enviar recordatorio con el botón **`WhatsApp`** a los clientes próximos a vencer.
3. **Revisar `Cumpleaños`:** Verificar si hay algún cliente destacado en azul fuerte hoy para felicitarlo.
4. **Durante el día:** Registrar nuevos clientes, pagos o abonos y entregar/enviar su **Comprobante de pago** (el archivo Excel se actualizará automáticamente con cada movimiento).
