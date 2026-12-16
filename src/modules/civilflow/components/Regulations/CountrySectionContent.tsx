/** Contenido de una pestaña normativa de un país distinto de Colombia: las tablas de criterios
 *  del perfil y el marco legal RCI. Se pintan DENTRO del acordeón normal (mismo componente que
 *  NTC/RAS en Colombia), no como una tarjeta separada. Ej: pestaña «RNE IS.010» → velocidades
 *  y presiones de agua fría/caliente con su artículo fuente. */
import { etiquetaClase, type PerfNormas } from '../../constants/countryStandards.ts';
import type { NormaRciPais } from '../../constants/rciCountryStandards.ts';
import { criteriosPais } from './CountryCriteria.tsx';
import { RegTable } from './shared.tsx';

/** Columnas compartidas por las tablas de criterios del país. */
const CABECERA = ['Parámetro', 'Valor', 'Unidad', 'Respaldo', 'Fuente / artículo'] as const;

function TablaCriterios({
  perfil,
  rci,
  red,
}: {
  perfil: PerfNormas;
  rci: NormaRciPais;
  red: string;
}) {
  const filas = criteriosPais(perfil, rci)
    .filter((c) => c.red === red)
    .map((c) => [c.param, c.valor, c.uni, etiquetaClase(c.clase), c.fuente]);
  return (
    <RegTable
      caption={`Criterios de ${red} del perfil de ${perfil.nombre}`}
      headers={CABECERA}
      rows={filas}
    />
  );
}

/** Marco legal de incendios del país; misma información que el perfil RCI usa en los checks. */
function TablaIncendios({ perfil, rci }: { perfil: PerfNormas; rci: NormaRciPais }) {
  return (
    <RegTable
      caption={`Marco legal de incendios de ${perfil.nombre}`}
      headers={['Concepto', 'Referencia', 'Detalle']}
      rows={[
        ['Código local', rci.codLocal, perfil.fuente.rci],
        ['Rociadores', rci.exigeRoc, rci.refRoc || 'Sin artículo nacional verificado'],
        ['Montantes', rci.exigeSP, rci.refSP || 'Sin artículo nacional verificado'],
        ['Adopción NFPA', '—', rci.adopNac],
        ['Norma eléctrica', rci.normElec, '—'],
        ['Sísmico', rci.normSis || '—', rci.parLabel || rci.citaRci],
        [
          'Norma de diseño',
          rci.citaRci,
          'NFPA 13 (Standard for the Installation of Sprinkler Systems)',
        ],
      ]}
    />
  );
}

/** Contenido de la sección id (pais-af, pais-san, pais-ll, pais-gas, pais-rci). */
export function CountrySectionContent({
  id,
  perfil,
  rci,
}: {
  id: string;
  perfil: PerfNormas;
  rci: NormaRciPais;
}) {
  switch (id) {
    case 'pais-af':
      return <TablaCriterios perfil={perfil} rci={rci} red="af" />;
    case 'pais-san':
      return <TablaCriterios perfil={perfil} rci={rci} red="san" />;
    case 'pais-ll':
      return <TablaCriterios perfil={perfil} rci={rci} red="ll" />;
    case 'pais-gas':
      return <TablaCriterios perfil={perfil} rci={rci} red="gas" />;
    case 'pais-rci':
      return <TablaIncendios perfil={perfil} rci={rci} />;
    default:
      return null;
  }
}
