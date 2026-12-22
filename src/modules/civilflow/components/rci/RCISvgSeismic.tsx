import { useId } from 'react';
import './RCISvgSeismic.css';

const rojo = '#ff829d';
const verde = '#80dbc0';
const acero = '#bfd0d6';
const borde = '#65767e';
const oro = '#ffbd51';

function Abrazadera({
  x,
  y,
  vertical = false,
  longitudinal = false,
}: {
  x: number;
  y: number;
  vertical?: boolean;
  longitudinal?: boolean;
}) {
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${vertical ? 90 : 0})`}
      stroke={longitudinal ? '#265748' : '#812a43'}
      fill={longitudinal ? '#58af96' : '#dc5778'}
      strokeWidth="1.3"
    >
      <path d="M-24 -7h8v3h32v-3h8V7h-8V4h-32v3h-8Z" />
      <path d="M-20 -2H20" stroke={longitudinal ? verde : rojo} />
    </g>
  );
}

function Cota({ y, xs, color }: { y: number; xs: number[]; color: string }) {
  return (
    <g stroke={color} transform={`translate(0 ${y})`}>
      <path d={`M${xs[0]} 0H${xs.at(-1)}`} />
      {xs.map((x) => (
        <path key={x} d={`M${x} -5v10`} />
      ))}
    </g>
  );
}

function Planta() {
  return (
    <svg
      viewBox="0 0 520 229"
      role="img"
      aria-label="Planta de la troncal con riostras transversales y longitudinales antes y después del codo"
    >
      <path d="M12 65H421Q453 65 453 97V217" fill="none" stroke={borde} strokeWidth="28" />
      <path d="M12 65H421Q453 65 453 97V217" fill="none" stroke={acero} strokeWidth="25" />
      <g fill={acero} stroke={borde}>
        <path d="M13 52q-8 6 0 13t0 13q-7-5 0-13" />
        <path d="M440 217q6-7 13 0t13 0" />
        {[140, 285].map((x) => (
          <path key={x} d={`M${x - 7} 52V6q3-4 7 0t7 0v46q-7 7-14 0Z`} />
        ))}
      </g>
      <text x="212" y="28" textAnchor="middle">
        ramales
      </text>
      {[70, 214, 359, 407].map((x) => (
        <g key={x}>
          <Abrazadera x={x} y={65} vertical />
          <text x={x} y={x === 407 ? 34 : 105} fill={rojo} textAnchor="middle" fontWeight="bold">
            {x === 407 ? 'T*' : 'T'}
          </text>
        </g>
      ))}
      {[101, 141, 190].map((y) => (
        <g key={y}>
          <Abrazadera x={453} y={y} />
          <text x="485" y={y + 5} fill={rojo} fontWeight="bold">
            {y === 101 ? 'T*' : 'T'}
          </text>
        </g>
      ))}
      <Abrazadera x={140} y={65} longitudinal />
      <text x="140" y="98" fill={verde} fontWeight="bold" textAnchor="middle">
        Lg
      </text>
      <Cota y={117} xs={[12, 70, 214, 359]} color={rojo} />
      <g fill={rojo} textAnchor="middle">
        <text x="40" y="135">
          ≤ 1,8 m
        </text>
        <text x="142" y="135">
          ≤ 12,2 m
        </text>
        <text x="286" y="135">
          ≤ 12,2 m
        </text>
      </g>
      <Cota y={150} xs={[12, 140]} color={verde} />
      <Cota y={184} xs={[12, 285]} color={verde} />
      <g fill={verde}>
        <text x="12" y="168">
          ≤ 12,2 m del extremo
        </text>
        <text x="149" y="202" textAnchor="middle">
          ≤ 24,4 m entre longitudinales
        </text>
        <text x="149" y="220" textAnchor="middle">
          (aquí la siguiente es la T* del codo)
        </text>
      </g>
    </svg>
  );
}

function Corte({ longitudinal = false }: { longitudinal?: boolean }) {
  const color = longitudinal ? verde : rojo;
  return (
    <g transform={`translate(0 ${longitudinal ? 117 : 0})`}>
      <g stroke={borde}>
        {Array.from({ length: 20 }, (_, i) => (
          <path key={i} d={`M${16 + i * 11} 12l9-9`} />
        ))}
        <path d="M15 12H238" stroke={acero} strokeWidth="2" />
        <path d="M60 6V71" stroke={acero} strokeWidth="4" />
        <path d="M52 15h16v4H52zM55 56h10v6H55z" fill={acero} />
      </g>
      <g stroke={color} fill="none">
        <path d="M72 62 120 14" strokeWidth="8" />
        <path d="M108 15h24" strokeWidth="4" />
        <path d="M88 59h43M120 59q0-12-9-21" />
        <circle cx="117" cy="17" r="2" stroke={borde} />
      </g>
      <text x="136" y="49" fill={color}>
        ≥ 45°
      </text>
      {longitudinal ? (
        <g fill={acero} stroke={borde}>
          <path d="M15 62H238V80H15Z" />
          <path d="M15 65H238M15 77H238" />
          <rect x="52" y="58" width="16" height="25" />
        </g>
      ) : (
        <g>
          <circle cx="60" cy="70" r="13" fill={acero} stroke={rojo} strokeWidth="3" />
          <path d="M60 60a10 10 0 0 1 0 20q8-8 0-10t0-10" fill={borde} />
        </g>
      )}
      <text x="126" y="98" fill={color} fontWeight="bold" textAnchor="middle">
        {longitudinal ? 'Lg · longitudinal' : 'T · transversal'}
      </text>
      <text x="126" y="113" textAnchor="middle">
        {longitudinal ? 'mirando el tubo de lado' : 'mirando a lo largo del tubo'}
      </text>
    </g>
  );
}

function Elevacion({ losaRestr }: { losaRestr: boolean }) {
  return (
    <svg
      viewBox="0 0 300 229"
      role="img"
      aria-label="Elevación del montante con riostra de cuatro vías, losas y acoples flexibles"
    >
      <path d="M113 7q5-5 12 0t12 0v215q-6 5-12 0t-12 0Z" fill={acero} stroke={borde} />
      <Abrazadera x={125} y={30} />
      <g fill={rojo} fontWeight="bold">
        <text x="161" y="26">
          Riostra de
        </text>
        <text x="161" y="43">
          cuatro vías
        </text>
      </g>
      {[89, 174].map((y) => (
        <g key={y}>
          <path d={`M8 ${y - 8}h100v16H8M142 ${y - 8}h135v16H142Z`} fill="#28333b" stroke={borde} />
          <text x="15" y={y + 5} fill="#d3dfe3">
            losa
          </text>
        </g>
      ))}
      {[69, 109, 154, 194].map((y) => (
        <rect key={y} x="109" y={y - 5} width="32" height="10" rx="1" fill={oro} stroke="#a06a17" />
      ))}
      <text x="161" y="73" fill={oro} fontWeight="bold">
        Acople flexible
      </text>
      {losaRestr ? (
        <>
          <text x="161" y="128">
            La losa hace
          </text>
          <text x="161" y="145">
            de apoyo
          </text>
        </>
      ) : (
        <>
          <Abrazadera x={125} y={132} />
          <text x="161" y="137" fill={rojo}>
            Intermedia
          </text>
        </>
      )}
    </svg>
  );
}

export function SismoSvg({ losaRestr }: { losaRestr: boolean }) {
  const id = useId();
  return (
    <figure className="rci-bracing" aria-labelledby={id}>
      <div className="rci-bracing-grid">
        <div>
          <strong id={id}>Planta: troncal con cambio de dirección</strong>
          <Planta />
          <div className="rci-bracing-key">
            <b style={{ color: rojo }}>T</b>
            <span>
              Transversal: limita el movimiento lateral. Cada ≤ 12,2 m, la última a ≤ 1,8 m del
              extremo.
            </span>
            <b style={{ color: verde }}>Lg</b>
            <span>
              Longitudinal: evita el deslizamiento en el eje. Cada ≤ 24,4 m, la última a ≤ 12,2 m
              del extremo.
            </span>
            <b style={{ color: rojo }}>T*</b>
            <span>
              A ≤ 0,6 m del codo, también es longitudinal del otro tramo. Cp y Ø pueden reducir las
              separaciones.
            </span>
          </div>
        </div>
        <div>
          <strong>Cortes</strong>
          <svg
            viewBox="0 0 252 235"
            role="img"
            aria-label="Cortes transversal y longitudinal con inclinación de al menos 45 grados"
          >
            <Corte />
            <Corte longitudinal />
          </svg>
        </div>
        <div>
          <strong>Elevación: montante</strong>
          <Elevacion losaRestr={losaRestr} />
          <div>
            Acoples a ≤ 0,6 m arriba y abajo del montante. En cada losa, a ≤ 0,3 m encima y ≤ 0,6 m
            debajo.
          </div>
          {!losaRestr && (
            <div>
              Las losas no restringen el montante. Consulta la fila de cuatro vías para las riostras
              intermedias.
            </div>
          )}
        </div>
      </div>
    </figure>
  );
}
