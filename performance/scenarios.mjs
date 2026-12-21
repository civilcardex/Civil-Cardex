import assert from 'node:assert/strict';
import {compute, clasificar} from '../src/modules/civilflow/lib/rci/index.ts';
import {ejemploVerificacion} from '../src/modules/civilflow/lib/rci/example.ts';
import {ramalRci,montanteRci} from '../src/modules/civilflow/utils/rci/__tests__/extractTestHelpers.ts';
import {extraerGris} from '../src/modules/civilflow/utils/rci/extract.ts';
import {proyectarEnSegmento,segmentosSeCruzan} from '../src/modules/civilflow/lib/shared/geometry.ts';
import {calcAPU,calcResumenPresupuesto} from '../src/modules/civilmanager/calc.ts';
import {ORDEN_PERFILES} from './generators.mjs';

// Un colector por piso, máximo 25 ramales de cinco rociadores por colector.
export function pisosRci(n) {
 return Array.from({length:Math.ceil(n/25)},(_,p)=>{
 const ramales=[];
 const count=Math.min(25,n-25*p);
 for(let i=0;i<count;i++){
 const x=i*4;
 ramales.push(ramalRci('r'+i,Array.from({length:6},(_,j)=>[x,(j-5)*3]),15,5),ramalRci('t'+i,[[x,0],[x+4,0]],4,0));
 }
 return {planId:'p'+p,label:'P'+p,npt:p*5,doc:{ramales,bajantes:[montanteRci({x:count*4})]}};
 });
}

export function presupuesto(n){
 const insumos=Array.from({length:n*2},(_,i)=>({id:'i'+i,costo_unitario:1000*(i%10+1)}));
 const catalogo=new Map(insumos.map(i=>[i.id,i]));
 const apus=Array.from({length:n/2},(_,i)=>({id:'a'+i,recursos_ins:Array.from({length:4},(_,j)=>({insumo_id:'i'+(4*i+j),consumo:1,desperdicios_pct:0}))}));
 const items=Array.from({length:n},(_,i)=>({id:'item'+i,apu_id:'a'+Math.floor(i/2),cantidad:2}));
 const config={pct_administracion:10,pct_imprevistos:5,pct_utilidad:10,iva_pct:19};
 const esperado=insumos.reduce((s,i)=>s+i.costo_unitario,0)*4*1269/1000;
 return ()=>{
 const costos=new Map(apus.map(a=>[a.id,calcAPU(a,[],[],insumos,null,0,0,false,false,undefined,undefined,catalogo)]));
 const total=calcResumenPresupuesto(items,costos,null,config).valorTotal;
 assert.equal(total,esperado);
 return total;
 };
}

export function geometria(n){
 let suma=0;
 for(let i=0;i<n;i++){
 const a=[i,0],b=[i+10,0],p=[i+5,3];
 const proy=proyectarEnSegmento(p,a,b);
 suma+=proy.dist+proy.t+Number(segmentosSeCruzan(a,b,p,[i+5,-3]));
 }
 assert.equal(suma,n*4.5);
 return suma;
}

export function extraer(pisos,n){
 const redes=Object.values(extraerGris(pisos).estado.redes);
 const filas=redes.flatMap(r=>r.ramales);
 assert.equal(filas.length,n);
 assert.equal(filas.reduce((s,f)=>s+f.dib,0),n*5);
 return filas.reduce((s,f)=>s+f.Lr,0);
}
export function casoRci(){
 const estado=ejemploVerificacion();
 const resultado=compute(estado,clasificar(estado));
 assert.equal(resultado.bomba.Pnom,141);
 return resultado.bomba.Pnom;
}

// Extracción gris (extraerGris) + cálculo completo (compute) sobre n ramales RCI
// (Red Contra Incendio): asserts salida no vacía y finita (redes, filas, Pnom, checks).
export function rciExtractCompute(pisos,n){
  const gris=extraerGris(pisos);
  const redes=Object.values(gris.estado.redes);
  const filas=redes.flatMap(r=>r.ramales);
  assert.ok(redes.length>0,'rciExtractCompute: sin redes');
  assert.equal(filas.length,n);
  assert.equal(filas.reduce((s,f)=>s+f.dib,0),n*5);
  const res=compute(gris.estado,clasificar(gris.estado));
  assert.ok(Number.isFinite(res.bomba.Pnom)&&res.bomba.Pnom>0,'rciExtractCompute: Pnom no finito');
  assert.ok(Number.isFinite(res.Qroc),'rciExtractCompute: Qroc no finito');
  assert.ok(res.checks.length>0,'rciExtractCompute: sin verificaciones');
  return res.bomba.Pnom+res.Qroc+res.Nop+filas.reduce((s,f)=>s+f.Lr,0);
}

// Puntos fijos independientes del perfil: RCI 50/250/1000, geometría 100k pares, presupuesto 100/1000.
export function escenariosDedicados(medir){
  const out=[];
  for(const n of [50,250,1000]){
    const pisos=pisosRci(n);
    out.push(medir('rci.extractCompute',`rci${n}`,()=>rciExtractCompute(pisos,n),n,5));
  }
  out.push(medir('geometry.projectCross','geo100000',()=>geometria(100000),200000,5));
  // Escalas civilmanager: 5000 y 10000 items. Si una corrida supera 30 s se corta a
  // 1 rep medida (el caso NO se recorta) y `reps` lo delata en el JSON.
  for(const n of [100,1000,5000,10000])
    out.push(medir('manager.apuBudget',`presupuesto${n}`,presupuesto(n),n,5,{presupuestoMs:30000}));
  return out;
}

export function escenarios(perfil,medir){
 const idx=ORDEN_PERFILES.indexOf(perfil);
 assert.ok(idx>=0);
 const count=[2,10,50,200,500,1000][idx];
 const puntos=[100,500,1000,2000,5000,25000][idx];
 const items=[20,100,500,2000,5000,10000][idx];
 const pisos=pisosRci(count);
 return [
 medir('geometry.projectCross',perfil,()=>geometria(puntos),puntos*2,7),
 medir('rci.extract',perfil,()=>extraer(pisos,count),count*5,5),
 medir('manager.apuBudget',perfil,presupuesto(items),items,5)
 ];
}
