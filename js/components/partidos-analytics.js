import { db, collection, getDocs, query, where, auth } from '../firebase-config.js';
import { compararEfemeridesAsc, renderTop3CardHTML } from '../ui.js';
import { todosLosJugadores, equipoIdActivo } from '../mod-jugadores.js';
import { todosLosEquipos } from '../mod-equipos.js';
import { DEFAULT_ACCIONES, esTarjetaAmarillaPropia, esTarjetaRojaPropia } from '../mod-directo.js';

export let valoracionesMediasJugadores = {};

export function resetValoracionesMedias() {
    valoracionesMediasJugadores = {};
}

export async function actualizarEstadisticasDashboard(partidos, ahora = new Date()) {
    const cardChart = document.getElementById('dash-chart-card');
    const badgePartidos = document.getElementById('dash-partidos-count-badge');
    const containerTop3 = document.getElementById('dash-top3-container');
    const containerTarjetas = document.getElementById('dash-tarjetas-container');

    // 1. Actualizar ficha de PRÓXIMO PARTIDO en el Dashboard
    const elProxPartido = document.getElementById('dash-proximo-partido');
    const elProxPartidoSub = document.getElementById('dash-proximo-partido-sub');
    const partidosFuturos = (partidos || []).filter(p => {
        if (!p.fecha) return false;
        const horaStr = p.hora || '00:00';
        return new Date(`${p.fecha}T${horaStr}`) >= ahora;
    }).sort((a, b) => new Date(`${a.fecha}T${a.hora || '00:00'}`) - new Date(`${b.fecha}T${b.hora || '00:00'}`));

    if (elProxPartido) {
        if (partidosFuturos.length > 0) {
            const prox = partidosFuturos[0];
            const eqAct = todosLosEquipos.find(eq => eq.id === (prox.equipoId || equipoIdActivo));
            const nomMiEquipo = eqAct?.nombre || 'Mi Equipo';
            const nomRival = prox.rival || 'Rival';
            const esLoc = prox.esLocal !== false;
            const vsTexto = esLoc ? `${nomMiEquipo} vs ${nomRival}` : `${nomRival} vs ${nomMiEquipo}`;
            const fechaFormateada = prox.fecha.split('-').reverse().join('/');

            elProxPartido.innerText = prox.rival ? (esLoc ? `vs ${nomRival}` : `@ ${nomRival}`) : vsTexto;
            elProxPartido.setAttribute('title', vsTexto);
            if (elProxPartidoSub) {
                elProxPartidoSub.innerHTML = `<i class="fa-regular fa-clock mr-1 text-amber-500"></i>${fechaFormateada} - ${prox.hora || 'Por definir'}${prox.lugar ? ` (${prox.lugar})` : ''}`;
            }
        } else {
            elProxPartido.innerText = "Sin programar";
            if (elProxPartidoSub) elProxPartidoSub.innerText = "No hay partidos futuros";
        }
    }

    // 2. Filtrar partidos jugados hasta la fecha (finalizados o cuya fecha/hora ya ha pasado)
    const partidosJugados = (partidos || []).filter(p => {
        if (p.cronometro?.periodo === 'Finalizado') return true;
        if (!p.fecha) return false;
        const hStr = p.hora || '00:00';
        const d = new Date(`${p.fecha}T${hStr}`);
        return d < ahora;
    });

    const numPartidosJugados = partidosJugados.length;
    if (badgePartidos) {
        badgePartidos.innerText = `${numPartidosJugados} partido${numPartidosJugados === 1 ? '' : 's'} jugado${numPartidosJugados === 1 ? '' : 's'}`;
    }

    const eqId = equipoIdActivo;
    const jugadoresEquipo = todosLosJugadores.filter(j => j.equipoId === eqId);
    let statsGlobales = {};
    jugadoresEquipo.forEach(j => {
        statsGlobales[j.id] = {
            id: j.id,
            nombre: j.nombre,
            dorsal: j.dorsal || '',
            posicion: j.posicion || '',
            faltasRecibidas: 0,
            faltasCometidas: 0,
            tPuerta: 0,
            tFuera: 0,
            amarillas: 0,
            rojas: 0,
            partidosJugados: 0,
            valoracionTotal: 0
        };
    });

    try {
        const efemPromises = partidosJugados.map(p => getDocs(collection(db, 'partidos', p.id, 'efemerides')));
        const snaps = await Promise.all(efemPromises);

        const finalizadosOrdenados = [...partidosJugados].sort((a, b) => new Date(`${b.fecha}T${b.hora || '00:00'}`) - new Date(`${a.fecha}T${a.hora || '00:00'}`));
        const ultimoPartido = finalizadosOrdenados[0];

        const METRICAS_GRAFICO = [
            "Asistencias",
            "Goles propios",
            "Gol rival",
            "Tiros Propios",
            "Tiros Rival",
            "Falta cometida",
            "Falta recibida",
            "T. Amarillas"
        ];

        let metricasUltimo = {};
        let metricasTodos = {};
        METRICAS_GRAFICO.forEach(m => {
            metricasUltimo[m] = 0;
            metricasTodos[m] = 0;
        });

        snaps.forEach((snap, idx) => {
            const partidoActual = partidosJugados[idx];
            const esUltimo = ultimoPartido && partidoActual.id === ultimoPartido.id;
            const pConfigAcc = partidoActual.configAcciones || DEFAULT_ACCIONES;
            const participantesPartido = new Set((partidoActual.titulares || []).filter(Boolean));
            const tarjetasPartido = {};

            snap.forEach(d => {
                const data = d.data();
                const jId = data.jugadorId;
                const eTipo = (data.tipo || data.accionId || '').toLowerCase();
                const accInfo = pConfigAcc ? pConfigAcc.find(a => (a.id || '').toLowerCase() === eTipo) : null;
                const accNombre = (data.nombre || (accInfo ? accInfo.nombre : eTipo) || '').toLowerCase();

                if ((eTipo === 'sustitucion' || eTipo === 'sustitucion-lesion' || eTipo === 'cambio') && data.jugadorEntraId) {
                    participantesPartido.add(data.jugadorEntraId);
                }

                let categoriaGrafico = null;
                const esRival = Boolean(data.rival || data.ambito === 'rival' || eTipo.includes('rival') || accNombre.includes('rival'));
                const esGol = (eTipo.startsWith('gol-') || eTipo === 'gol' || accNombre.startsWith('gol')) && !accNombre.includes('parada');

                if (eTipo === 'asistencia' || accNombre.includes('asistencia')) {
                    categoriaGrafico = "Asistencias";
                } else if (esGol && esRival) {
                    categoriaGrafico = "Gol rival";
                } else if (esGol && !esRival) {
                    categoriaGrafico = "Goles propios";
                } else if (eTipo === 'tiro-puerta' || eTipo === 'tiro-fuera' || accNombre.includes('tiro a puerta') || accNombre.includes('tiro fuera')) {
                    categoriaGrafico = "Tiros Propios";
                } else if (eTipo === 'tiro-rival' || eTipo === 'parada' || accNombre.includes('tiro rival') || accNombre.includes('parada')) {
                    categoriaGrafico = "Tiros Rival";
                } else if (eTipo === 'falta-cometida' || accNombre.includes('falta cometida')) {
                    categoriaGrafico = "Falta cometida";
                } else if (eTipo === 'falta-recibida' || accNombre.includes('falta recibida')) {
                    categoriaGrafico = "Falta recibida";
                } else if ((eTipo === 'amarilla' || eTipo === 'tarjeta-amarilla' || accNombre.includes('amarilla')) && !esRival) {
                    categoriaGrafico = "T. Amarillas";
                }

                if (categoriaGrafico) {
                    if (esUltimo) {
                        metricasUltimo[categoriaGrafico] = (metricasUltimo[categoriaGrafico] || 0) + 1;
                    }
                    metricasTodos[categoriaGrafico] = (metricasTodos[categoriaGrafico] || 0) + 1;
                }

                if (jId) {
                    participantesPartido.add(jId);
                    if (!statsGlobales[jId]) {
                        const jug = todosLosJugadores.find(x => x.id === jId);
                        statsGlobales[jId] = {
                            id: jId,
                            nombre: data.jugadorNombre || jug?.nombre || 'Desconocido',
                            dorsal: data.jugadorDorsal || jug?.dorsal || '',
                            posicion: jug?.posicion || '',
                            faltasRecibidas: 0,
                            faltasCometidas: 0,
                            tPuerta: 0,
                            tFuera: 0,
                            amarillas: 0,
                            rojas: 0,
                            partidosJugados: 0,
                            valoracionTotal: 0
                        };
                    }

                    const sg = statsGlobales[jId];
                    const nomStr = (data.nombre || '').toLowerCase();

                    if (eTipo === 'falta-recibida' || nomStr.includes('falta recibida')) {
                        sg.faltasRecibidas++;
                    } else if (eTipo === 'falta-cometida' || nomStr.includes('falta cometida')) {
                        sg.faltasCometidas++;
                    } else if (eTipo === 'tiro-puerta' || nomStr.includes('tiro a puerta')) {
                        sg.tPuerta++;
                    } else if (eTipo === 'tiro-fuera' || nomStr.includes('tiro fuera')) {
                        sg.tFuera++;
                    } else if (esTarjetaAmarillaPropia(data)) {
                        sg.amarillas++;
                        if (!tarjetasPartido[jId]) tarjetasPartido[jId] = { amarillas: 0, rojasExplicitas: 0 };
                        tarjetasPartido[jId].amarillas++;
                    } else if (esTarjetaRojaPropia(data)) {
                        if (!tarjetasPartido[jId]) tarjetasPartido[jId] = { amarillas: 0, rojasExplicitas: 0 };
                        tarjetasPartido[jId].rojasExplicitas++;
                    }

                    if (accInfo) {
                        if (accInfo.score !== undefined) {
                            sg.valoracionTotal += parseFloat(accInfo.score) || 0;
                        } else if (accInfo.isPositive === true) {
                            sg.valoracionTotal += 1;
                        } else if (accInfo.isPositive === false) {
                            sg.valoracionTotal -= 1;
                        }
                    }
                }
            });

            // Consolidar expulsiones por partido (roja directa o doble amarilla, sin duplicar)
            Object.entries(tarjetasPartido).forEach(([jId, tp]) => {
                const rojasEfectivas = Math.max(tp.rojasExplicitas, tp.amarillas >= 2 ? 1 : 0);
                if (rojasEfectivas > 0 && statsGlobales[jId]) {
                    statsGlobales[jId].rojas += rojasEfectivas;
                }
            });

            participantesPartido.forEach(pId => {
                if (!statsGlobales[pId]) {
                    const jug = todosLosJugadores.find(x => x.id === pId);
                    statsGlobales[pId] = {
                        id: pId,
                        nombre: jug?.nombre || 'Desconocido',
                        dorsal: jug?.dorsal || '',
                        posicion: jug?.posicion || '',
                        faltasRecibidas: 0,
                        faltasCometidas: 0,
                        tPuerta: 0,
                        tFuera: 0,
                        amarillas: 0,
                        rojas: 0,
                        partidosJugados: 0,
                        valoracionTotal: 0
                    };
                }
                statsGlobales[pId].partidosJugados++;
            });
        });

        const nuevasValoraciones = {};
        Object.values(statsGlobales).forEach(sg => {
            nuevasValoraciones[sg.id] = {
                jugados: sg.partidosJugados,
                total: Number(sg.valoracionTotal.toFixed(1)),
                media: sg.partidosJugados > 0 ? Number((sg.valoracionTotal / sg.partidosJugados).toFixed(1)) : null
            };
        });
        valoracionesMediasJugadores = nuevasValoraciones;
        document.dispatchEvent(new Event('valoracionesActualizadas'));

        // 1. Render TOP 5 Líderes en Dashboard con total y media por partidos jugados
        if (containerTop3) {
            const divisorPartidos = Math.max(1, numPartidosJugados);
            const getTop5 = (key) => Object.values(statsGlobales)
                .filter(p => p[key] > 0)
                .sort((a, b) => b[key] - a[key])
                .slice(0, 5)
                .map(p => ({
                    id: p.id,
                    nombre: p.nombre,
                    dorsal: p.dorsal,
                    valor: p[key],
                    media: (p[key] / divisorPartidos).toFixed(1)
                }));

            containerTop3.innerHTML = [
                renderTop3CardHTML('Faltas Recibidas', 'fa-shield-halved', 'text-blue-500', 'bg-blue-50', getTop5('faltasRecibidas')),
                renderTop3CardHTML('Faltas Cometidas', 'fa-gavel', 'text-amber-600', 'bg-amber-50', getTop5('faltasCometidas')),
                renderTop3CardHTML('Tiros a Puerta', 'fa-bullseye', 'text-emerald-500', 'bg-emerald-50', getTop5('tPuerta')),
                renderTop3CardHTML('Tiros Fuera', 'fa-xmark', 'text-slate-500', 'bg-slate-100', getTop5('tFuera'))
            ].join('');
        }

        // 2. Render Tabla de Tarjetas y Disciplina en Dashboard
        if (containerTarjetas) {
            const jugadoresConTarjetas = Object.values(statsGlobales)
                .filter(p => p.amarillas > 0 || p.rojas > 0)
                .sort((a, b) => (b.rojas * 3 + b.amarillas) - (a.rojas * 3 + a.amarillas));

            if (jugadoresConTarjetas.length === 0) {
                containerTarjetas.innerHTML = `
                    <div class="flex flex-col items-center justify-center py-8 text-center text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                        <div class="w-12 h-12 rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center text-xl mb-2">
                            <i class="fa-solid fa-shield-heart"></i>
                        </div>
                        <p class="font-bold text-slate-700 text-sm">¡Fair Play Impecable!</p>
                        <p class="text-xs text-slate-500 mt-0.5">Ningún jugador tiene tarjetas amarillas o rojas registradas en los partidos del equipo.</p>
                    </div>
                `;
            } else {
                containerTarjetas.innerHTML = `
                    <div class="overflow-x-auto">
                        <table class="w-full text-sm text-left">
                            <thead class="text-xs text-slate-500 uppercase bg-slate-50 whitespace-nowrap">
                                <tr>
                                    <th class="px-4 py-2.5 rounded-l-lg font-bold">Jugador</th>
                                    <th class="px-3 py-2.5 text-center font-bold">
                                        <span class="inline-flex items-center gap-1.5 text-amber-600">
                                            <span class="w-3 h-4 bg-amber-400 rounded-xs border border-amber-500 shadow-xs inline-block"></span> Amarillas
                                        </span>
                                    </th>
                                    <th class="px-3 py-2.5 text-center font-bold">
                                        <span class="inline-flex items-center gap-1.5 text-rose-600">
                                            <span class="w-3 h-4 bg-rose-600 rounded-xs border border-rose-700 shadow-xs inline-block"></span> Rojas
                                        </span>
                                    </th>
                                    <th class="px-3 py-2.5 text-center font-bold text-slate-700">Total Tarjetas</th>
                                    <th class="px-4 py-2.5 rounded-r-lg text-center font-bold">Estado / Sanción</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100 whitespace-nowrap">
                                ${jugadoresConTarjetas.map(j => {
                                    let badgeEstado = '<span class="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md text-[11px] font-medium">Activo</span>';
                                    if (j.amarillas >= 5) {
                                        badgeEstado = `<span class="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-md text-[11px] font-bold">Ciclo cumplido (${Math.floor(j.amarillas / 5)})</span>`;
                                    } else if (j.amarillas === 4) {
                                        badgeEstado = '<span class="px-2 py-0.5 bg-yellow-100 text-yellow-800 rounded-md text-[11px] font-bold animate-pulse">Apercibido (4)</span>';
                                    } else if (j.rojas > 0) {
                                        badgeEstado = `<span class="px-2 py-0.5 bg-rose-100 text-rose-800 rounded-md text-[11px] font-bold">Expulsión (${j.rojas})</span>`;
                                    }
                                    return `
                                        <tr class="hover:bg-slate-50 transition-colors">
                                            <td class="px-4 py-2.5">
                                                <div class="flex items-center gap-2">
                                                    <span class="w-6 h-6 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs shrink-0">
                                                        ${j.dorsal || '-'}
                                                    </span>
                                                    <div>
                                                        <span class="font-bold text-slate-800 text-sm">${j.nombre}</span>
                                                        ${j.posicion ? `<span class="text-xs text-slate-400 ml-1">(${j.posicion})</span>` : ''}
                                                    </div>
                                                </div>
                                            </td>
                                            <td class="px-3 py-2.5 text-center">
                                                <span class="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full ${j.amarillas > 0 ? 'bg-amber-100 text-amber-800 font-black' : 'text-slate-400'} text-xs">
                                                    ${j.amarillas}
                                                </span>
                                            </td>
                                            <td class="px-3 py-2.5 text-center">
                                                <span class="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full ${j.rojas > 0 ? 'bg-rose-100 text-rose-800 font-black' : 'text-slate-400'} text-xs">
                                                    ${j.rojas}
                                                </span>
                                            </td>
                                            <td class="px-3 py-2.5 text-center font-black text-slate-800 text-sm">
                                                ${j.amarillas + j.rojas}
                                            </td>
                                            <td class="px-4 py-2.5 text-center">
                                                ${badgeEstado}
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                `;
            }
        }

        // 3. Render Gráfico de Rendimiento (si hay último partido)
        if (!cardChart) return;
        if (!ultimoPartido) {
            cardChart.classList.add('hidden');
            return;
        }

        const rivalNom = ultimoPartido.rival || 'Rival';
        const equipoNom = todosLosEquipos.find(eq => eq.id === (ultimoPartido.equipoId || equipoIdActivo))?.nombre || 'Mi Eq.';
        const matchTitleChart = ultimoPartido.esLocal === false ? `${rivalNom} - ${equipoNom}` : `${equipoNom} - ${rivalNom}`;
        document.getElementById('dash-chart-title').innerText = `Último Partido: ${matchTitleChart}`;

        const numPartidosMedia = Math.max(1, numPartidosJugados);
        const allKeys = METRICAS_GRAFICO;

        cardChart.classList.remove('hidden');
        const canvas = document.getElementById('rendimientoChart');
        if (window.dashChartInstance) window.dashChartInstance.destroy();

        if (!window.Chart) {
            try {
                await new Promise((resolve, reject) => {
                    const s = document.createElement('script');
                    s.src = "https://cdn.jsdelivr.net/npm/chart.js";
                    s.onload = resolve;
                    s.onerror = reject;
                    document.head.appendChild(s);
                });
            } catch (e) {}
        }

        if (window.Chart) {
            window.dashChartInstance = new Chart(canvas, {
                type: 'bar',
                data: {
                    labels: allKeys,
                    datasets: [
                        {
                            label: 'Último partido',
                            data: allKeys.map(k => metricasUltimo[k] || 0),
                            backgroundColor: 'rgba(52, 211, 153, 0.85)',
                            borderColor: 'rgb(16, 185, 129)',
                            borderWidth: 1.5,
                            borderRadius: 6,
                            order: 2
                        },
                        {
                            label: `Media (${numPartidosMedia} part.)`,
                            data: allKeys.map(k => Number(((metricasTodos[k] || 0) / numPartidosMedia).toFixed(1))),
                            type: 'line',
                            backgroundColor: 'rgba(59, 130, 246, 0.1)',
                            borderColor: 'rgb(59, 130, 246)',
                            borderWidth: 2,
                            pointBackgroundColor: 'rgb(59, 130, 246)',
                            pointRadius: 4,
                            borderDash: [5, 5],
                            tension: 0.25,
                            order: 1
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            display: true,
                            position: 'top',
                            labels: { boxWidth: 12, font: { size: 12, weight: '500' } }
                        },
                        tooltip: {
                            callbacks: {
                                label: function(context) {
                                    const val = context.parsed.y;
                                    return `${context.dataset.label}: ${val}`;
                                }
                            }
                        }
                    },
                    scales: {
                        y: {
                            beginAtZero: true,
                            ticks: { precision: 0, stepSize: 1 },
                            grid: { color: 'rgba(226, 232, 240, 0.8)' }
                        },
                        x: {
                            grid: { display: false },
                            ticks: {
                                font: { size: 11, weight: '500' },
                                maxRotation: 25,
                                minRotation: 0
                            }
                        }
                    }
                }
            });
        }
    } catch (e) {
        console.error("No se pudieron cargar estadisticas del dashboard:", e);
        if (cardChart) cardChart.classList.add('hidden');
    }
}

export async function obtenerEstadisticasJugador(jugadorId, eqId = null, partidosEnMemoria = []) {
    const targetEqId = eqId || equipoIdActivo;
    if (!jugadorId || !targetEqId) return null;

    const ahora = new Date();
    let partidosLista = (partidosEnMemoria || []).filter(p => p.equipoId === targetEqId);
    if (partidosLista.length === 0 && auth.currentUser) {
        try {
            const q = query(collection(db, 'partidos'), where('equipoId', '==', targetEqId));
            const snap = await getDocs(q);
            snap.forEach(d => partidosLista.push({ id: d.id, ...d.data() }));
        } catch (err) {
            console.warn("Error consultando partidos del jugador:", err);
        }
    }

    const partidosJugadosEquipo = partidosLista.filter(p => {
        if (p.cronometro?.periodo === 'Finalizado') return true;
        if (!p.fecha) return false;
        const hStr = p.hora || '00:00';
        return new Date(`${p.fecha}T${hStr}`) < ahora;
    }).sort((a, b) => new Date(`${a.fecha}T${a.hora || '00:00'}`) - new Date(`${b.fecha}T${b.hora || '00:00'}`));

    const equipoObj = todosLosEquipos.find(e => e.id === targetEqId);
    const esF7 = equipoObj?.modalidad === 'Fútbol 7';
    const duracionReglamentaria = esF7 ? 50 : 90;

    const efemSnaps = await Promise.all(
        partidosJugadosEquipo.map(p => getDocs(collection(db, 'partidos', p.id, 'efemerides')))
    );

    const totales = {
        partidosEquipo: partidosJugadosEquipo.length,
        convocatorias: 0,
        jugados: 0,
        titularidades: 0,
        suplencias: 0,
        minutos: 0,
        goles: 0,
        asistencias: 0,
        tirosPuerta: 0,
        tirosFuera: 0,
        paradas: 0,
        golesEncajadosEnCampo: 0,
        faltasRecibidas: 0,
        faltasCometidas: 0,
        amarillas: 0,
        rojas: 0,
        partidosPerdidosSancion: 0,
        partidosPerdidosLesion: 0,
        recuperaciones: 0,
        pasesCorrectos: 0,
        valoracionTotal: 0
    };

    const historial = [];

    partidosJugadosEquipo.forEach((par, idx) => {
        const snap = efemSnaps[idx];
        const efemerides = [];
        snap.forEach(d => efemerides.push({ id: d.id, ...d.data() }));
        efemerides.sort(compararEfemeridesAsc);

        const configAcc = par.configAcciones || DEFAULT_ACCIONES;
        const convocados = par.convocados || [];
        const titulares = par.titulares || [];

        const esConvocado = convocados.includes(jugadorId) || titulares.includes(jugadorId);
        const esTitular = titulares.includes(jugadorId);

        const minCrono = par.cronometro?.tiempoAcumulado ? Math.floor(par.cronometro.tiempoAcumulado / 60000) : 0;
        const minFinal = minCrono > 0 ? minCrono : duracionReglamentaria;

        let entrada = esTitular ? 0 : null;
        let minsPartido = 0;
        let jugoEnPartido = esTitular;

        let golesP = 0;
        let asisP = 0;
        let tPuertaP = 0;
        let tFueraP = 0;
        let paradasP = 0;
        let golesEncP = 0;
        let fRecP = 0;
        let fComP = 0;
        let amarP = 0;
        let rojP = 0;
        let rojasExplicitasP = 0;
        let recupP = 0;
        let pasesP = 0;
        let scoreP = 0;

        efemerides.forEach(ef => {
            const eTipo = (ef.tipo || ef.accionId || '').toLowerCase();
            const accInfo = configAcc.find(a => (a.id || '').toLowerCase() === eTipo);
            const accNom = (ef.nombre || accInfo?.nombre || eTipo || '').toLowerCase();

            let minEv = 0;
            if (ef.tiempoAnotado) {
                minEv = parseInt(String(ef.tiempoAnotado).split(':')[0], 10) || 0;
            } else if (ef.minutoMs !== undefined) {
                minEv = Math.floor(ef.minutoMs / 60000);
            } else if (ef.minuto !== undefined) {
                minEv = parseInt(ef.minuto, 10) || 0;
            }

            if (eTipo === 'sustitucion' || eTipo === 'sustitucion-lesion' || eTipo === 'cambio') {
                const saleId = ef.jugadorId || ef.jugadorSaleId;
                const entraId = ef.jugadorEntraId;

                if (saleId === jugadorId && entrada !== null) {
                    minsPartido += Math.max(0, minEv - entrada);
                    entrada = null;
                }
                if (entraId === jugadorId) {
                    jugoEnPartido = true;
                    if (entrada === null) {
                        entrada = minEv;
                    }
                }
            }

            if ((eTipo === 'gol-rival' || accNom.includes('gol rival')) && entrada !== null) {
                golesEncP++;
            }

            if (ef.jugadorId === jugadorId) {
                jugoEnPartido = true;

                if (eTipo.startsWith('gol-') && eTipo !== 'gol-rival') {
                    golesP++;
                } else if (!eTipo.includes('rival') && accNom.startsWith('gol') && !accNom.includes('parada')) {
                    golesP++;
                }

                if (eTipo === 'asistencia' || accNom.includes('asistencia')) {
                    asisP++;
                }
                if (eTipo === 'tiro-puerta' || accNom.includes('tiro a puerta')) {
                    tPuertaP++;
                }
                if (eTipo === 'tiro-fuera' || accNom.includes('tiro fuera')) {
                    tFueraP++;
                }
                if (eTipo.startsWith('parada') || accNom.includes('parada')) {
                    paradasP++;
                }
                if (eTipo === 'falta-recibida' || accNom.includes('falta recibida')) {
                    fRecP++;
                }
                if (eTipo === 'falta-cometida' || accNom.includes('falta cometida')) {
                    fComP++;
                }
                if (esTarjetaAmarillaPropia(ef)) {
                    amarP++;
                    if ((amarP >= 2 || ef.dobleAmarilla) && entrada !== null) {
                        minsPartido += Math.max(0, minEv - entrada);
                        entrada = null;
                    }
                }
                if (esTarjetaRojaPropia(ef)) {
                    rojasExplicitasP++;
                    if (entrada !== null) {
                        minsPartido += Math.max(0, minEv - entrada);
                        entrada = null;
                    }
                }
                if (eTipo === 'recuperacion' || accNom.includes('recuperaci')) {
                    recupP++;
                }
                if (eTipo === 'pase-correcto' || accNom.includes('pase correcto')) {
                    pasesP++;
                }

                if (accInfo) {
                    if (accInfo.score !== undefined) {
                        scoreP += parseFloat(accInfo.score) || 0;
                    } else if (accInfo.isPositive === true) {
                        scoreP += 1;
                    } else if (accInfo.isPositive === false) {
                        scoreP -= 1;
                    }
                }
            }
        });

        if (entrada !== null) {
            const cierreMin = minFinal > entrada ? minFinal : entrada + 1;
            minsPartido += Math.max(0, cierreMin - entrada);
        }

        rojP = Math.max(rojasExplicitasP, amarP >= 2 ? 1 : 0);

        if (esConvocado || jugoEnPartido) {
            totales.convocatorias++;
        }

        if (jugoEnPartido) {
            totales.jugados++;
            if (esTitular) totales.titularidades++;
            else totales.suplencias++;

            totales.minutos += minsPartido;
            totales.goles += golesP;
            totales.asistencias += asisP;
            totales.tirosPuerta += tPuertaP;
            totales.tirosFuera += tFueraP;
            totales.paradas += paradasP;
            totales.golesEncajadosEnCampo += golesEncP;
            totales.faltasRecibidas += fRecP;
            totales.faltasCometidas += fComP;
            totales.amarillas += amarP;
            totales.rojas += rojP;
            totales.recuperaciones += recupP;
            totales.pasesCorrectos += pasesP;
            totales.valoracionTotal += scoreP;
        }

        const esSancionadoPartido = !esConvocado && !jugoEnPartido && Array.isArray(par.sancionados) && par.sancionados.includes(jugadorId);
        const esLesionadoPartido = !esConvocado && !jugoEnPartido && Array.isArray(par.lesionados) && par.lesionados.includes(jugadorId);

        if (esSancionadoPartido) totales.partidosPerdidosSancion++;
        if (esLesionadoPartido) totales.partidosPerdidosLesion++;

        if (esConvocado || jugoEnPartido || esSancionadoPartido) {
            historial.push({
                partidoId: par.id,
                fecha: par.fecha || '',
                rival: par.rival || 'Rival',
                esLocal: par.esLocal !== false,
                resultado: par.resultado || '-',
                rol: esSancionadoPartido ? 'Sancionado' : (esTitular ? 'Titular' : (jugoEnPartido ? 'Suplente' : 'Sin minutos')),
                jugo: jugoEnPartido,
                minutos: minsPartido,
                goles: golesP,
                asistencias: asisP,
                tirosTotal: tPuertaP + tFueraP,
                paradas: paradasP,
                golesEncajados: golesEncP,
                amarillas: amarP,
                rojas: rojP,
                valoracion: Number(scoreP.toFixed(1))
            });
        }
    });

    return {
        totales,
        historial
    };
}
