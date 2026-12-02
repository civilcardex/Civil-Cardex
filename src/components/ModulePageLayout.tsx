import Navbar from './Navbar.tsx';

interface ModulePageLayoutProps {
  title: string;
  children: React.ReactNode;
  mainClassName?: string;
  /** Id del módulo (flow/manage/...) para fijar el color de acento por CSS. */
  moduleId?: string;
  /** Ajusta el main al hueco EXACTO entre navbar y footer (sin scroll de página). Para
   *  pantallas de una vista (p. ej. «En construcción»); el footer mide ~5.5rem fijos. */
  fitViewport?: boolean;
}

/** Esqueleto de las páginas de módulo: Navbar, contenido, footer y enlace para saltar al contenido. */
export default function ModulePageLayout({
  children,
  mainClassName = '',
  moduleId,
  fitViewport = false,
}: ModulePageLayoutProps) {
  return (
    <>
      <a
        href="#main-content"
        className="font-geist-mono sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary focus:text-on-primary focus:rounded"
      >
        Saltar al contenido principal
      </a>
      <Navbar />
      <main
        id="main-content"
        data-module={moduleId}
        className={`module-main flex-grow pt-16 ${fitViewport ? 'module-main-fit' : ''} ${mainClassName}`}
      >
        {children}
      </main>
      <footer className="module-footer border-t border-outline-variant">
        <div className="flex flex-col md:flex-row justify-between items-center px-6 lg:px-8 py-8 w-full gap-4">
          <span className="font-geist-mono text-[11px] tracking-[0.08em] font-bold uppercase">
            <span className="ccx-silver">Civil</span>
            <span className="ccx-gold"> Cardex</span>
          </span>
          <span className="font-geist-mono text-[13px] text-on-surface-variant uppercase">
            © 2026 Civil Cardex. Todos los derechos reservados.
          </span>
        </div>
      </footer>
    </>
  );
}
