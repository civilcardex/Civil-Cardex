export function VrpSvg() {
  return (
    <>
      {' '}
      <img
        src="/iconos_civilflow/diseno_redes/rci/floorBranch.webp"
        alt="Derivación del piso con VRP, detector de flujo, prueba, drenaje y gabinete con reguladora"
        style={{
          display: 'block',
          width: '100%',
          height: 'auto',
          maxWidth: '100%',
          margin: '0 auto',
        }}
      />
      <p style={{ margin: '4px 0 0', fontSize: 11.5, lineHeight: 1.45, color: 'var(--txt2)' }}>
        Esquema típico de referencia. Desde la tee, la VCP, el detector de flujo y la conexión de
        prueba y drenaje quedan a altura accesible; luego la tubería sube a la cota de los ramales
        con dos codos (la bajada se suma a la L del tramo que llega a la derivación). La prueba y
        drenaje, y la válvula de alivio cuando hay VRP, descargan a la columna de desagüe. La VRP
        protege la red del piso; el montante sigue con la presión completa. La válvula reguladora va
        en la salida de 1½" del gabinete y es independiente de la VRP: un restrictor solo limita con
        flujo; el regulador controla también la estática. Con VRP, NFPA 13 pide manómetros antes y
        después, válvula de alivio y prueba de la válvula.
      </p>
    </>
  );
}
