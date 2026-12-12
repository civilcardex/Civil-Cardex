import { Environment, Paddle } from 'npm:@paddle/paddle-node-sdk@3.12.0';
import { paddleConfigurado, PADDLE_API_BASE, PADDLE_API_KEY } from './payment_utils.ts';

export { ApiError, EventName, type EventEntity } from 'npm:@paddle/paddle-node-sdk@3.12.0';

/** Entorno de pago elegido por la URL base configurada: URL de sandbox → entorno de pruebas; cualquier otra → producción.
 *  Ej: base de sandbox → las órdenes y sesiones nacen marcadas 'sandbox', nunca como producción. */
export const entornoPaddle =
  PADDLE_API_BASE === 'https://sandbox-api.paddle.com'
    ? Environment.sandbox
    : Environment.production;

/** Cliente de Paddle listo solo si la clave corresponde a la URL base configurada; si no, null.
 *  Cada llamador decide ante null: webhook y portal cortan con error de configuración, y los avisos por correo devuelven "sin confirmar" para reintentar. */
export const paddle = paddleConfigurado()
  ? new Paddle(PADDLE_API_KEY, { environment: entornoPaddle })
  : null;
