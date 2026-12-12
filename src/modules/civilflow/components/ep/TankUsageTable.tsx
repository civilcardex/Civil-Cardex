import { EP_USO_CAT, type EpcUso } from './epCatalog.ts';

/** Muestra el consumo diario por uso en la página de cisterna y su modal. Por ejemplo, 2 habitantes a 150 litros diarios suman 300 litros al día. */
export function TankUsageTable({
  usos,
  cdia,
  editable = true,
  mostrarCaudal = false,
  guardar,
}: {
  usos: EpcUso[];
  cdia: number;
  editable?: boolean;
  mostrarCaudal?: boolean;
  guardar: (json: string) => void;
}) {
  const setUsos = (arr: EpcUso[]) => guardar(JSON.stringify(arr));
  const updUso = (i: number, f: 'k' | 'c' | 'd', v: string | number): void => {
    const arr = usos.map((u, j) =>
      j === i ? { ...u, [f]: f === 'k' ? Number(v) : Number(v) || 0 } : u,
    );
    if (f === 'k') arr[i].d = EP_USO_CAT[Number(v)]?.[2] ?? arr[i].d;
    setUsos(arr);
  };
  return (
    <>
      <table className="ep-usos">
        <thead>
          <tr>
            <th>Uso</th>
            <th>Cantidad</th>
            <th>Unidad</th>
            <th>Dotación</th>
            <th>L/d</th>
            <th>%</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {usos.map((u, i) => {
            const cat = EP_USO_CAT[u.k];
            const q = u.c * u.d;
            return (
              <tr key={i}>
                <td>
                  <select
                    value={String(u.k)}
                    onChange={(e) => updUso(i, 'k', e.target.value)}
                    aria-label={`Uso ${i + 1}`}
                    disabled={!editable}
                  >
                    {EP_USO_CAT.map((x, j) => (
                      <option key={x[0]} value={String(j)}>
                        {x[0]}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={String(u.c)}
                    onChange={(e) => updUso(i, 'c', e.target.value)}
                    aria-label={`Cantidad ${i + 1}`}
                    disabled={!editable}
                  />
                </td>
                <td className="ep-dim">{cat[1]}</td>
                <td>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={String(u.d)}
                    onChange={(e) => updUso(i, 'd', e.target.value)}
                    aria-label={`Dotación ${i + 1}`}
                    title={`L/${cat[1]}·d · referencial ${cat[2]}`}
                    disabled={!editable}
                  />
                </td>
                <td className="ep-num">{cdia ? q.toFixed(0) : '0'}</td>
                <td className="ep-num">{cdia ? Math.round((100 * q) / cdia) : 0}%</td>
                <td>
                  <button
                    type="button"
                    className="ep-uso-x"
                    onClick={() => setUsos(usos.filter((_, j) => j !== i))}
                    aria-label={`Quitar uso ${i + 1}`}
                    disabled={usos.length <= 1 || !editable}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="ep-usos-foot">
        <button
          type="button"
          className="ep-btn-lt"
          onClick={() => setUsos([...usos, { k: 1, c: 0, d: EP_USO_CAT[1][2] }])}
          disabled={!editable}
        >
          + Agregar uso
        </button>
        <span className="ep-dim">
          Consumo diario <b>{cdia.toFixed(0)} L/d</b> = {(cdia / 1000).toFixed(2)} m³/d
          {mostrarCaudal && <> · caudal medio {(cdia / 86400).toFixed(3)} L/s</>}
        </span>
      </div>
    </>
  );
}
