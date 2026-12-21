import { db, collection, getDocs, deleteDoc, doc } from '../firebase-config.js';
import { mostrarNotificacion, confirmarAccion, extraerTiempoEfemeride, compararEfemeridesAsc, compararEfemeridesDesc, formatearTiempoAnotado, renderTop3CardHTML } from '../ui.js';
import { todosLosJugadores } from '../mod-jugadores.js';
import { todosLosEquipos } from '../mod-equipos.js';
import { DEFAULT_ACCIONES, DEFAULT_ACCIONES_RIVAL, asegurarCornersEnLista, esTarjetaAmarillaPropia, esTarjetaRojaPropia } from '../mod-directo.js';
import { buildDistribucionChartConfig, getTemporalChartState, updateTemporalSelectorUI, renderTemporalChartFromCurrentPayload, bindTemporalChartControls } from './graficos-partido.js';
import { exportarPartidoPDF } from './pdf-partido.js';
import { abrirModalAccionPartido, recalcularResultadoPartido } from './modal-accion-partido.js';

let currentShareText = "";
let currentStatsPartido = null;
let currentStatsEfemerides = [];
let currentStatsJugadores = {};
let currentStatsConfigAcc = [];
let currentStatsResumen = {};
let currentStatsChartPayload = null;
let statsModalEventsBound = false;

export function initModalEstadisticasPartido() {
    bindTemporalChartControls(() => currentStatsChartPayload);

    if (statsModalEventsBound) return;
    statsModalEventsBound = true;

    document.getElementById('btn-close-modal-estadisticas')?.addEventListener('click', () => {
        document.getElementById('modal-estadisticas').classList.add('hidden');
    });
    document.getElementById('btn-done-modal-estadisticas')?.addEventListener('click', () => {
        document.getElementById('modal-estadisticas').classList.add('hidden');
    });

    document.getElementById('btn-share-modal-estadisticas')?.addEventListener('click', async () => {
        if (!currentShareText) return;
        if (navigator.share) {
            try {
                await navigator.share({
                    title: 'Estadísticas del Partido',
                    text: currentShareText
                });
            } catch (err) {
                console.error('Error al compartir', err);
            }
        } else {
            navigator.clipboard.writeText(currentShareText).then(() => {
                mostrarNotificacion("Estadísticas copiadas al portapapeles");
            }).catch(() => {
                mostrarNotificacion("No se pudo copiar", true);
            });
        }
    });

    document.getElementById('btn-export-pdf')?.addEventListener('click', async () => {
        const btn = document.getElementById('btn-export-pdf');
        const { mode, lineasFilter } = getTemporalChartState();
        await exportarPartidoPDF({
            partido: currentStatsPartido,
            efemerides: currentStatsEfemerides,
            statsJugadores: currentStatsJugadores,
            configAcc: currentStatsConfigAcc,
            resumen: currentStatsResumen,
            chartPayload: currentStatsChartPayload,
            temporalChartMode: mode,
            temporalLineasFilter: lineasFilter
        }, btn);
    });
}

export async function abrirEstadisticas(par, getPartidosEnMemoria = () => []) {
    const modal = document.getElementById('modal-estadisticas');
    if (!modal) return;

    currentStatsPartido = par;

    modal.classList.remove('hidden');
    document.getElementById('stats-timeline-container').innerHTML = '<div class="text-center p-4"><i class="fa-solid fa-spinner fa-spin text-2xl text-slate-400"></i></div>';
    document.getElementById('stats-global-container').innerHTML = '';
    document.getElementById('stats-players-list').innerHTML = '';

    const equipoActual = todosLosEquipos.find(eq => eq.id === par.equipoId) || { nombre: 'Mi Equipo', escudo: '' };
    const escudoLocal = equipoActual.escudo ? `<img src="${equipoActual.escudo}" class="w-10 h-10 object-contain" alt="Local" crossorigin="anonymous">` : `<div class="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400"><i class="fa-solid fa-shield"></i></div>`;
    const escudoRivalImg = par.escudoRival ? `<img src="${par.escudoRival}" class="w-10 h-10 object-contain" alt="Rival" crossorigin="anonymous">` : `<div class="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400"><i class="fa-solid fa-shield"></i></div>`;
    const nomLocal = equipoActual.nombre;
    const nomRival = par.rival || 'Rival';

    let eqIzdaEscudo, eqIzdaNombre, eqDchaEscudo, eqDchaNombre;
    if (par.esLocal === false) {
        eqIzdaEscudo = escudoRivalImg; eqIzdaNombre = nomRival;
        eqDchaEscudo = escudoLocal; eqDchaNombre = nomLocal;
    } else {
        eqIzdaEscudo = escudoLocal; eqIzdaNombre = nomLocal;
        eqDchaEscudo = escudoRivalImg; eqDchaNombre = nomRival;
    }

    let fechaFormateada = '';
    if (par.fecha) {
        const p = par.fecha.split('-');
        fechaFormateada = p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : par.fecha;
    }
    const fechaHora = `${fechaFormateada} ${par.hora ? '- ' + par.hora : ''}`;
    const headerHtml = `
        <div class="flex items-center gap-3">
            ${eqIzdaEscudo}
            <span class="font-bold text-slate-700 text-lg">${eqIzdaNombre}</span>
        </div>
        <div class="flex flex-col items-center">
            <span class="text-xs text-slate-400 font-medium bg-slate-100 px-2 py-1 rounded-full">${fechaHora}</span>
            <span class="text-sm font-bold text-slate-500 mt-1">VS</span>
        </div>
        <div class="flex items-center gap-3 text-right">
            <span class="font-bold text-slate-700 text-lg">${eqDchaNombre}</span>
            ${eqDchaEscudo}
        </div>
    `;
    const infoContainer = document.getElementById('stats-match-info');
    if (infoContainer) {
        infoContainer.innerHTML = headerHtml;
    }

    let efemerides = [];
    try {
        const q = collection(db, 'partidos', par.id, 'efemerides');
        const snap = await getDocs(q);
        snap.forEach(d => efemerides.push({ id: d.id, ...d.data() }));
    } catch (e) {
        console.error("Error fetching efemerides:", e);
    }

    efemerides.sort(compararEfemeridesAsc);
    const configAcc = par.configAcciones || DEFAULT_ACCIONES;
    const configRivalStats = asegurarCornersEnLista(par.configAccionesRival || DEFAULT_ACCIONES_RIVAL);

    let golesMios = 0;
    let golesRival = 0;
    let cornersFavor = 0;
    let cornersContra = 0;
    let totalAcciones = efemerides.length;
    let positivas = 0;

    let statsJugadores = {};

    const titulares = (par.titulares || []).filter(id => id && id !== 'undefined' && id !== 'null');
    titulares.forEach(id => {
        statsJugadores[id] = { mins: 0, goles: 0, asis: 0, tPuerta: 0, tFuera: 0, faltasRecibidas: 0, faltasCometidas: 0, amarillas: 0, rojas: 0, rojasExplicitas: 0, dobleAmarilla: false, pos: 0, neg: 0, scoreValor: 0, entrada: 0, salida: null };
    });

    const minFinal = par.cronometro && par.cronometro.tiempoAcumulado ? Math.floor(par.cronometro.tiempoAcumulado / 60000) : 90;
    let distribucion = {};
    let temporalData = {};
    let temporalEvents = [];
    let colorByAcc = {};
    let iconByAcc = {};

    const twColors = {
        emerald: '#10b981', blue: '#3b82f6', amber: '#f59e0b', yellow: '#facc15', rose: '#f43f5e',
        slate: '#64748b', purple: '#a855f7', indigo: '#6366f1', red: '#ef4444'
    };

    efemerides.forEach(ef => {
        const eTipo = ef.tipo || ef.accionId;
        const accInfoPropio = configAcc.find(a => a.id === eTipo);
        const accInfoRival = configRivalStats.find(a => a.id === eTipo);
        const accInfo = accInfoPropio || accInfoRival;
        const accNombre = ef.nombre || (accInfo ? accInfo.nombre : eTipo);
        let minParse = 0;
        if (ef.tiempoAnotado) {
            minParse = parseInt(ef.tiempoAnotado.split(':')[0], 10) || 0;
        } else if (ef.minutoMs) {
            minParse = Math.floor(ef.minutoMs / 60000);
        } else if (ef.minuto) {
            minParse = ef.minuto;
        }

        if (accInfo || accNombre) {
            distribucion[accNombre] = (distribucion[accNombre] || 0) + 1;

            if (!temporalData[accNombre]) {
                temporalData[accNombre] = [];
            }
            temporalData[accNombre].push({ x: minParse, y: distribucion[accNombre], tiempo: ef.tiempoAnotado || `${minParse}'` });

            if (!colorByAcc[accNombre]) {
                let colorHex = '#64748b';
                const colorClassRef = ef.color || (accInfo && accInfo.color) || '';
                if (colorClassRef) {
                    const match = colorClassRef.match(/(emerald|blue|amber|yellow|rose|slate|purple|indigo|red)/);
                    if (match) colorHex = twColors[match[1]];
                }
                colorByAcc[accNombre] = colorHex;
            }
            if (!iconByAcc[accNombre]) {
                iconByAcc[accNombre] = ef.icon || ((accInfo && accInfo.icon) ? accInfo.icon : 'fa-circle');
            }

            if ((accInfo && accInfo.isPositive) || ef.isPositive) positivas++;

            const eTipoLow = (eTipo || '').toLowerCase();
            const accNomLow = (accNombre || '').toLowerCase();
            const jugNombreEv = (ef.jugadorNombre && ef.jugadorNombre !== 'undefined')
                ? ef.jugadorNombre
                : (todosLosJugadores.find(j => j.id === ef.jugadorId)?.nombre || '');
            const esRivalEv = Boolean(
                ef.rival ||
                ef.ambito === 'rival' ||
                eTipoLow.includes('rival') ||
                accNomLow.includes('rival') ||
                eTipoLow === 'corner-contra'
            );
            const isPosEv = Boolean((accInfo && accInfo.isPositive === true) || ef.isPositive === true);
            const isNegEv = Boolean((accInfo && accInfo.isPositive === false) || ef.isPositive === false);

            temporalEvents.push({
                minuto: minParse,
                tiempo: ef.tiempoAnotado || `${minParse}'`,
                periodo: ef.periodo || '1ª Parte',
                tipo: eTipoLow,
                nombre: accNombre,
                jugador: jugNombreEv,
                esRival: esRivalEv,
                isPositive: isPosEv,
                isNegative: isNegEv,
                colorHex: colorByAcc[accNombre] || '#64748b',
                icon: iconByAcc[accNombre] || 'fa-circle'
            });
        }

        if (eTipo && typeof eTipo === 'string' && eTipo.startsWith('gol-')) {
            if (eTipo === 'gol-rival') {
                golesRival++;
            } else {
                golesMios++;
                if (ef.jugadorId && statsJugadores[ef.jugadorId]) {
                    statsJugadores[ef.jugadorId].goles++;
                }
            }
        }
        if (ef.jugadorId && ef.jugadorId !== 'undefined' && ef.jugadorId !== 'null') {
            if (!statsJugadores[ef.jugadorId]) {
                statsJugadores[ef.jugadorId] = { mins: 0, goles: 0, asis: 0, tPuerta: 0, tFuera: 0, faltasRecibidas: 0, faltasCometidas: 0, amarillas: 0, rojas: 0, rojasExplicitas: 0, dobleAmarilla: false, pos: 0, neg: 0, scoreValor: 0, entrada: null, salida: null };
            }
            if (ef.jugadorNombre && ef.jugadorNombre !== 'undefined') statsJugadores[ef.jugadorId].nombre = ef.jugadorNombre;
            if (ef.jugadorDorsal !== undefined && ef.jugadorDorsal !== null && ef.jugadorDorsal !== 'undefined') statsJugadores[ef.jugadorId].dorsal = ef.jugadorDorsal;
        }

        const eTipoStr = (eTipo || '').toLowerCase();
        const accNomStr = (accNombre || '').toLowerCase();

        if (eTipoStr === 'corner-favor' || eTipoStr === 'corner') {
            cornersFavor++;
        } else if (eTipoStr === 'corner-contra' || eTipoStr === 'corner-rival') {
            cornersContra++;
        }

        if (eTipo === 'asistencia') {
            if (ef.jugadorId && statsJugadores[ef.jugadorId]) statsJugadores[ef.jugadorId].asis++;
        }
        if (eTipoStr === 'tiro-puerta' || accNomStr.includes('tiro a puerta')) {
            if (ef.jugadorId && statsJugadores[ef.jugadorId]) statsJugadores[ef.jugadorId].tPuerta++;
        }
        if (eTipoStr === 'tiro-fuera' || accNomStr.includes('tiro fuera')) {
            if (ef.jugadorId && statsJugadores[ef.jugadorId]) statsJugadores[ef.jugadorId].tFuera++;
        }
        if (eTipoStr === 'falta-recibida' || accNomStr.includes('falta recibida')) {
            if (ef.jugadorId && statsJugadores[ef.jugadorId]) statsJugadores[ef.jugadorId].faltasRecibidas++;
        }
        if (eTipoStr === 'falta-cometida' || accNomStr.includes('falta cometida')) {
            if (ef.jugadorId && statsJugadores[ef.jugadorId]) statsJugadores[ef.jugadorId].faltasCometidas++;
        }
        if (esTarjetaAmarillaPropia(ef)) {
            if (ef.jugadorId && statsJugadores[ef.jugadorId]) {
                const st = statsJugadores[ef.jugadorId];
                st.amarillas++;
                if (st.amarillas >= 2 || ef.dobleAmarilla) {
                    st.dobleAmarilla = true;
                    if (st.entrada !== null) {
                        st.mins += Math.max(0, minParse - st.entrada);
                        st.entrada = null;
                        st.salida = minParse;
                    }
                }
            }
        }
        if (esTarjetaRojaPropia(ef)) {
            if (ef.jugadorId && statsJugadores[ef.jugadorId]) {
                const st = statsJugadores[ef.jugadorId];
                st.rojasExplicitas = (st.rojasExplicitas || 0) + 1;
                if (st.entrada !== null) {
                    st.mins += Math.max(0, minParse - st.entrada);
                    st.entrada = null;
                    st.salida = minParse;
                }
            }
        }

        if (eTipo === 'sustitucion' || eTipo === 'sustitucion-lesion') {
            if (ef.jugadorId) {
                if (statsJugadores[ef.jugadorId]) {
                    const st = statsJugadores[ef.jugadorId];
                    if (st.entrada !== null) {
                        st.mins += (minParse - st.entrada);
                        st.entrada = null;
                        st.salida = minParse;
                    }
                }
            }
            if (ef.jugadorEntraId) {
                if (!statsJugadores[ef.jugadorEntraId]) {
                    statsJugadores[ef.jugadorEntraId] = { mins: 0, goles: 0, asis: 0, tPuerta: 0, tFuera: 0, faltasRecibidas: 0, faltasCometidas: 0, amarillas: 0, rojas: 0, rojasExplicitas: 0, dobleAmarilla: false, pos: 0, neg: 0, scoreValor: 0, entrada: minParse, salida: null };
                } else {
                    statsJugadores[ef.jugadorEntraId].entrada = minParse;
                    statsJugadores[ef.jugadorEntraId].salida = null;
                }
            }
        }

        if (ef.jugadorId && statsJugadores[ef.jugadorId] && accInfo) {
            if (accInfo.score !== undefined) {
                statsJugadores[ef.jugadorId].scoreValor += parseFloat(accInfo.score);
            } else {
                if (accInfo.isPositive) statsJugadores[ef.jugadorId].scoreValor += 1;
                else if (accInfo.isPositive === false) statsJugadores[ef.jugadorId].scoreValor -= 1;
            }
            if (accInfo.isPositive) statsJugadores[ef.jugadorId].pos++;
            else if (accInfo.isPositive === false) statsJugadores[ef.jugadorId].neg++;
        }
    });

    Object.keys(statsJugadores).forEach(id => {
        const st = statsJugadores[id];
        if (st.entrada !== null) {
            const endMin = minFinal > st.entrada ? minFinal : st.entrada + 1;
            st.mins += (endMin - st.entrada);
            st.entrada = null;
        }
        if (st.mins < 0) st.mins = 0;
        st.dobleAmarilla = Boolean(st.dobleAmarilla || (st.amarillas || 0) >= 2);
        st.rojas = Math.max(st.rojasExplicitas || 0, st.dobleAmarilla ? 1 : 0);
    });

    currentStatsEfemerides = efemerides;
    currentStatsJugadores = statsJugadores;
    currentStatsConfigAcc = configAcc;
    currentStatsResumen = {
        eqIzdaEscudo,
        eqIzdaNombre,
        eqDchaEscudo,
        eqDchaNombre,
        miEquipoNombre: nomLocal,
        fechaHora,
        headerHtml,
        golesMios,
        golesRival,
        cornersFavor,
        cornersContra,
        totalAcciones,
        positivas,
        minFinal
    };

    const statsGlobalEl = document.getElementById('stats-global-container');
    if (statsGlobalEl) {
        statsGlobalEl.className = 'grid grid-cols-2 sm:grid-cols-4 gap-4';
        statsGlobalEl.innerHTML = `
            <div class="bg-white p-4 rounded-xl border border-slate-100 shadow-sm text-center">
                <h5 class="text-slate-500 text-xs uppercase font-bold mb-1">Resultado Final</h5>
                <div class="text-3xl font-black text-slate-800">${par.resultado || (golesMios + ' - ' + golesRival)}</div>
            </div>
            <div class="bg-white p-4 rounded-xl border border-slate-100 shadow-sm text-center">
                <h5 class="text-slate-500 text-xs uppercase font-bold mb-1" title="Córners a favor - Córners en contra"><i class="fa-solid fa-flag text-emerald-500 mr-1"></i>Córners (F / C)</h5>
                <div class="text-3xl font-black text-emerald-600">${cornersFavor} <span class="text-slate-300 font-bold text-xl">-</span> <span class="text-amber-600">${cornersContra}</span></div>
            </div>
            <div class="bg-white p-4 rounded-xl border border-slate-100 shadow-sm text-center">
                <h5 class="text-slate-500 text-xs uppercase font-bold mb-1">Tot. Acciones</h5>
                <div class="text-3xl font-black text-blue-500">${totalAcciones}</div>
            </div>
            <div class="bg-white p-4 rounded-xl border border-slate-100 shadow-sm text-center">
                <h5 class="text-slate-500 text-xs uppercase font-bold mb-1">% Acciones Pos.</h5>
                <div class="text-3xl font-black text-purple-500">${totalAcciones > 0 ? Math.round((positivas / totalAcciones) * 100) : 0}%</div>
            </div>
        `;
    }

    const validPlayerIds = Object.keys(statsJugadores).filter(id => id && id !== 'undefined' && id !== 'null');

    let totalFaltasRecibidas = 0;
    let totalFaltasCometidas = 0;
    let totalTirosPuerta = 0;
    let totalTirosFuera = 0;

    efemerides.forEach(ef => {
        const eTipo = ef.tipo || ef.accionId || '';
        const eTipoStr = (eTipo || '').toLowerCase();
        const accNomStr = (ef.nombre || '').toLowerCase();

        if (eTipoStr === 'falta-recibida' || accNomStr.includes('falta recibida')) totalFaltasRecibidas++;
        if (eTipoStr === 'falta-cometida' || accNomStr.includes('falta cometida')) totalFaltasCometidas++;
        if ((eTipoStr === 'tiro-puerta' || accNomStr.includes('tiro a puerta') || eTipoStr.startsWith('gol-')) && !ef.rival && eTipo !== 'gol-rival') totalTirosPuerta++;
        if ((eTipoStr === 'tiro-fuera' || accNomStr.includes('tiro fuera')) && !ef.rival) totalTirosFuera++;
    });

    const sumFRec = validPlayerIds.reduce((sum, id) => sum + (statsJugadores[id]?.faltasRecibidas || 0), 0);
    const sumFCom = validPlayerIds.reduce((sum, id) => sum + (statsJugadores[id]?.faltasCometidas || 0), 0);
    const sumTPuerta = validPlayerIds.reduce((sum, id) => sum + (statsJugadores[id]?.tPuerta || 0), 0);
    const sumTFuera = validPlayerIds.reduce((sum, id) => sum + (statsJugadores[id]?.tFuera || 0), 0);

    totalFaltasRecibidas = Math.max(totalFaltasRecibidas, sumFRec);
    totalFaltasCometidas = Math.max(totalFaltasCometidas, sumFCom);
    totalTirosPuerta = Math.max(totalTirosPuerta, sumTPuerta);
    totalTirosFuera = Math.max(totalTirosFuera, sumTFuera);

    currentStatsResumen.totalFaltasRecibidas = totalFaltasRecibidas;
    currentStatsResumen.totalFaltasCometidas = totalFaltasCometidas;
    currentStatsResumen.totalTirosPuerta = totalTirosPuerta;
    currentStatsResumen.totalTirosFuera = totalTirosFuera;

    const maxMinuto = Math.max(minFinal > 0 ? minFinal : 80, ...temporalEvents.map(e => e.minuto), 10);

    currentStatsChartPayload = {
        distribucionLabels: Object.keys(distribucion),
        distribucionData: Object.values(distribucion),
        temporalData,
        temporalEvents,
        colorByAcc,
        iconByAcc,
        minFinal,
        maxMinuto
    };

    const getTop3Partido = (metricKey) => {
        return validPlayerIds.map(id => {
            const jug = todosLosJugadores.find(j => j.id === id);
            const efJug = efemerides.find(e => e.jugadorId === id);
            let jugNombre = jug?.nombre || efJug?.jugadorNombre || statsJugadores[id]?.nombre || '';
            if (!jugNombre || jugNombre === 'undefined') jugNombre = 'Jugador';
            let jugDorsal = (jug?.dorsal !== undefined && jug?.dorsal !== null) ? jug.dorsal : (efJug?.jugadorDorsal ?? (statsJugadores[id]?.dorsal ?? ''));
            if (jugDorsal === 'undefined') jugDorsal = '';
            return {
                id,
                nombre: jugNombre,
                dorsal: jugDorsal,
                valor: statsJugadores[id][metricKey] || 0
            };
        }).filter(p => p.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, 3);
    };

    const containerTop3Stats = document.getElementById('stats-top3-container');
    if (containerTop3Stats) {
        containerTop3Stats.innerHTML = [
            renderTop3CardHTML(`Faltas Recibidas (${totalFaltasRecibidas})`, 'fa-shield-halved', 'text-blue-500', 'bg-blue-50', getTop3Partido('faltasRecibidas')),
            renderTop3CardHTML(`Faltas Cometidas (${totalFaltasCometidas})`, 'fa-gavel', 'text-amber-600', 'bg-amber-50', getTop3Partido('faltasCometidas')),
            renderTop3CardHTML(`Tiros a Puerta (${totalTirosPuerta})`, 'fa-bullseye', 'text-emerald-500', 'bg-emerald-50', getTop3Partido('tPuerta')),
            renderTop3CardHTML(`Tiros Fuera (${totalTirosFuera})`, 'fa-xmark', 'text-slate-500', 'bg-slate-100', getTop3Partido('tFuera'))
        ].join('');
    }

    const jugListHTML = validPlayerIds.map(id => {
        const jug = todosLosJugadores.find(j => j.id === id);
        const efJug = efemerides.find(e => e.jugadorId === id);
        let jugNombre = jug?.nombre || efJug?.jugadorNombre || statsJugadores[id]?.nombre || '';
        if (!jugNombre || jugNombre === 'undefined') jugNombre = 'Jugador';
        let jugDorsal = (jug?.dorsal !== undefined && jug?.dorsal !== null) ? jug.dorsal : (efJug?.jugadorDorsal ?? (statsJugadores[id]?.dorsal ?? '-'));
        if (jugDorsal === 'undefined') jugDorsal = '-';
        const st = statsJugadores[id] || {};
        const mins = st.mins || 0;
        const goles = st.goles || 0;
        const asis = st.asis || 0;
        const tPuerta = st.tPuerta || 0;
        const tFuera = st.tFuera || 0;
        const fRec = st.faltasRecibidas || 0;
        const fCom = st.faltasCometidas || 0;
        const amarillas = st.amarillas || 0;
        const rojas = st.rojas || 0;
        const scoreVal = (typeof st.scoreValor === 'number' && !isNaN(st.scoreValor)) ? st.scoreValor : 0;
        const val = Number(scoreVal % 1 === 0 ? scoreVal : scoreVal.toFixed(2));
        let pColor = val > 0 ? 'text-emerald-500 font-bold' : (val < 0 ? 'text-red-500 font-bold' : 'text-slate-400');
        return `
            <tr class="hover:bg-slate-50 border-b border-slate-50 last:border-0 md:table-row">
                <td class="px-3 py-2 font-medium">#${jugDorsal} ${jugNombre}</td>
                <td class="px-2 py-2 text-center text-slate-600 font-bold">${mins}'</td>
                <td class="px-2 py-2 text-center text-emerald-600 font-bold">${goles}</td>
                <td class="px-2 py-2 text-center text-amber-600 font-bold">${asis}</td>
                <td class="px-2 py-2 text-center text-slate-600 font-bold">${tPuerta}</td>
                <td class="px-2 py-2 text-center text-slate-600 font-bold">${tFuera}</td>
                <td class="px-2 py-2 text-center text-blue-600 font-bold">${fRec}</td>
                <td class="px-2 py-2 text-center text-amber-700 font-bold">${fCom}</td>
                <td class="px-2 py-2 text-center font-bold">
                    ${amarillas > 0 ? `<span class="inline-block px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded text-[10px] mr-1">${amarillas}A</span>` : ''}
                    ${rojas > 0 ? `<span class="inline-block px-1.5 py-0.5 bg-rose-100 text-rose-800 rounded text-[10px]" title="${st.dobleAmarilla ? 'Expulsión por doble amarilla' : 'Tarjeta roja directa'}">${rojas}R${st.dobleAmarilla ? ' <span class="text-[9px] font-semibold">(2ªA)</span>' : ''}</span>` : ''}
                    ${amarillas === 0 && rojas === 0 ? '<span class="text-slate-300">-</span>' : ''}
                </td>
                <td class="px-2 py-2 text-center font-bold ${pColor}" title="Valoración: ${val}">${val > 0 ? '+' + val : val}</td>
            </tr>
        `;
    }).join('');
    document.getElementById('stats-players-list').innerHTML = jugListHTML || `<tr><td colspan="10" class="p-4 text-center text-slate-500 text-sm">No hay datos de jugadores</td></tr>`;

    let ordenTimelineStats = localStorage.getItem('statsTimelineOrder') || 'asc';

    const renderStatsTimeline = () => {
        const statsTlContainer = document.getElementById('stats-timeline-container');
        if (!statsTlContainer) return;

        const sortedEfems = [...efemerides].sort(ordenTimelineStats === 'desc' ? compararEfemeridesDesc : compararEfemeridesAsc);

        const segundasAmarillasIds = new Set();
        const amarillasCrono = {};
        [...efemerides].sort(compararEfemeridesAsc).forEach(ef => {
            if (ef.jugadorId && esTarjetaAmarillaPropia(ef)) {
                amarillasCrono[ef.jugadorId] = (amarillasCrono[ef.jugadorId] || 0) + 1;
                if (ef.dobleAmarilla || amarillasCrono[ef.jugadorId] >= 2) {
                    segundasAmarillasIds.add(ef.id);
                }
            }
        });

        const tlHTML = sortedEfems.map(ef => {
            const eTipo = ef.tipo || ef.accionId;
            const acc = configAcc.find(a => a.id === eTipo) || configRivalStats.find(a => a.id === eTipo);
            const esDobleAm = Boolean(ef.dobleAmarilla || segundasAmarillasIds.has(ef.id));
            const icon = ef.icon || (acc ? acc.icon : 'fa-bolt');
            const cl = esDobleAm ? 'text-rose-600' : (ef.color || (acc ? acc.color : 'text-slate-500'));
            const text = esDobleAm ? '2ª Amarilla (Tarjeta Roja)' : (ef.nombre || (acc ? acc.nombre : eTipo));

            const tInfo = extraerTiempoEfemeride(ef);
            const minText = formatearTiempoAnotado(tInfo.min, tInfo.sec);
            const periodoBadge = ef.periodo ? `<span class="text-[10px] font-semibold text-slate-400 ml-1.5 uppercase tracking-wider">(${ef.periodo})</span>` : '';

            let subText = (ef.jugadorNombre && ef.jugadorNombre !== 'undefined') ? ef.jugadorNombre : '';
            if (!subText && ef.jugadorId) {
                const jug = todosLosJugadores.find(j => j.id === ef.jugadorId);
                subText = jug ? jug.nombre : '';
            }
            if (!subText) {
                if (ef.esPropio || ef.ambito === 'propio' || eTipo === 'corner-favor') {
                    subText = nomLocal;
                } else if (ef.rival || eTipo === 'corner-contra' || (typeof eTipo === 'string' && eTipo.includes('rival'))) {
                    subText = nomRival;
                }
            }

            if (ef.jugadorEntraId || ef.jugadorEntraNombre) {
                const nombreEntra = ef.jugadorEntraNombre || todosLosJugadores.find(j => j.id === ef.jugadorEntraId)?.nombre || '';
                subText += ` <i class="fa-solid fa-arrow-right-long text-slate-400 mx-1"></i> ${nombreEntra}`;
            }

            const iconoTimelineHtml = esDobleAm
                ? `<span class="relative inline-block w-3.5 h-3.5" title="Expulsión por doble amarilla">
                        <span class="absolute left-0 top-0 w-2 h-3 rounded-[1px] bg-amber-400 border border-amber-500"></span>
                        <span class="absolute right-0 bottom-0 w-2 h-3 rounded-[1px] bg-rose-600 border border-rose-700"></span>
                    </span>`
                : `<i class="fa-solid ${icon}"></i>`;

            return `
                <div class="relative pl-6">
                    <div class="absolute -left-[13px] bg-white border-2 border-slate-200 rounded-full w-6 h-6 flex items-center justify-center text-[10px] ${cl} z-10 mt-1">${iconoTimelineHtml}</div>
                    <div class="bg-white border rounded-lg p-2 text-sm shadow-sm hover:shadow transition-shadow flex items-start justify-between">
                        <div class="flex-1 min-w-0 pr-2">
                            <span class="font-bold text-slate-700">${minText}</span>${periodoBadge} - <span class="font-semibold ${cl}">${text}</span>
                            ${subText ? `<div class="text-xs text-slate-500 mt-1"><i class="fa-regular fa-user mr-1"></i> ${subText}</div>` : ''}
                            ${ef.nota ? `<div class="text-xs text-slate-400 italic mt-0.5"><i class="fa-regular fa-comment mr-1"></i> ${ef.nota}</div>` : ''}
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                            <button class="require-editor btn-edit-efemeride-stats text-slate-400 hover:text-blue-600 p-1.5 rounded hover:bg-slate-100 transition-colors" data-id="${ef.id}" title="Editar Acción"><i class="fa-solid fa-pen text-xs"></i></button>
                            <button class="require-editor btn-del-efemeride-stats text-slate-400 hover:text-rose-600 p-1.5 rounded hover:bg-slate-100 transition-colors" data-id="${ef.id}" title="Eliminar Acción"><i class="fa-solid fa-trash text-xs"></i></button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        statsTlContainer.innerHTML = tlHTML || `<div class="text-slate-500 text-sm text-center mt-4">No hay eventos registrados</div>`;

        statsTlContainer.querySelectorAll('.btn-edit-efemeride-stats').forEach(btn => {
            btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const id = ev.currentTarget.getAttribute('data-id');
                const efTarget = efemerides.find(e => e.id === id);
                if (efTarget) {
                    abrirModalAccionPartido(par, efTarget, () => abrirEstadisticas(par, getPartidosEnMemoria), getPartidosEnMemoria());
                }
            });
        });

        statsTlContainer.querySelectorAll('.btn-del-efemeride-stats').forEach(btn => {
            btn.addEventListener('click', async (ev) => {
                ev.stopPropagation();
                const id = ev.currentTarget.getAttribute('data-id');
                if (await confirmarAccion("¿Eliminar este registro de acción?")) {
                    try {
                        await deleteDoc(doc(db, 'partidos', par.id, 'efemerides', id));
                        await recalcularResultadoPartido(par.id, getPartidosEnMemoria());
                        mostrarNotificacion("Acción eliminada");
                        abrirEstadisticas(par, getPartidosEnMemoria);
                    } catch (err) {
                        console.error("Error al eliminar acción:", err);
                        mostrarNotificacion("Error al eliminar acción", true);
                    }
                }
            });
        });
    };

    renderStatsTimeline();

    const btnToggleOrden = document.getElementById('btn-toggle-orden-stats');
    const lblOrden = document.getElementById('lbl-orden-stats');
    const iconOrden = document.getElementById('icon-orden-stats');
    const updateToggleUI = () => {
        if (lblOrden) lblOrden.innerText = ordenTimelineStats === 'desc' ? "90' ➔ 1'" : "1' ➔ 90'";
        if (iconOrden) {
            iconOrden.className = ordenTimelineStats === 'desc' ? "fa-solid fa-arrow-down-9-1 text-blue-600" : "fa-solid fa-arrow-down-1-9 text-blue-600";
        }
    };
    updateToggleUI();
    if (btnToggleOrden) {
        btnToggleOrden.onclick = () => {
            ordenTimelineStats = ordenTimelineStats === 'asc' ? 'desc' : 'asc';
            localStorage.setItem('statsTimelineOrder', ordenTimelineStats);
            updateToggleUI();
            renderStatsTimeline();
        };
    }

    const btnAddStats = document.getElementById('btn-add-accion-stats');
    if (btnAddStats) {
        btnAddStats.onclick = () => {
            abrirModalAccionPartido(par, null, () => abrirEstadisticas(par, getPartidosEnMemoria), getPartidosEnMemoria());
        };
    }

    let stText = `📊 ESTADÍSTICAS DEL PARTIDO\n`;
    stText += `Resultado: ${golesMios} - ${golesRival}\n`;
    stText += `Córners (Favor - Contra): ${cornersFavor} - ${cornersContra}\n\n`;
    stText += `Jugadores destacados:\n`;
    Object.keys(statsJugadores).forEach(id => {
        const jug = todosLosJugadores.find(j => j.id === id);
        if (!jug) return;
        const st = statsJugadores[id];
        const val = Number(st.scoreValor % 1 === 0 ? st.scoreValor : st.scoreValor.toFixed(2));
        stText += `- ${jug.nombre}: ${st.mins}' | Gol: ${st.goles} | Asi: ${st.asis} | T.Puerta: ${st.tPuerta} | T.Fuera: ${st.tFuera} | Val: ${val > 0 ? '+' + val : val}\n`;
    });
    currentShareText = stText;

    const wrapper = document.getElementById('stats-chart-wrapper');
    const canvas = document.getElementById('stats-chart');
    const temporalWrapper = document.getElementById('stats-temporal-chart-wrapper');
    const temporalCanvas = document.getElementById('stats-temporal-chart');

    if (Object.keys(distribucion).length > 0) {
        wrapper.classList.remove('hidden');
        if (temporalWrapper) temporalWrapper.classList.remove('hidden');

        if (window.statsChartInstance) window.statsChartInstance.destroy();
        if (window.temporalChartInstance) window.temporalChartInstance.destroy();

        if (!window.Chart) {
            try {
                await new Promise((resolve, reject) => {
                    const s = document.createElement('script');
                    s.src = "https://cdn.jsdelivr.net/npm/chart.js";
                    s.onload = resolve;
                    s.onerror = reject;
                    document.head.appendChild(s);
                });
            } catch (e) {
                console.error("No se pudo cargar Chart.js");
            }
        }

        if (window.Chart) {
            window.statsChartInstance = new Chart(canvas, buildDistribucionChartConfig(currentStatsChartPayload, false));

            if (temporalCanvas && Object.keys(temporalData).length > 0) {
                updateTemporalSelectorUI();
                renderTemporalChartFromCurrentPayload(currentStatsChartPayload);
            }
        }
    } else {
        wrapper.classList.add('hidden');
        if (temporalWrapper) temporalWrapper.classList.add('hidden');
    }
}
