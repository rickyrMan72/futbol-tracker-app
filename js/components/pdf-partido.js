import { mostrarNotificacion, extraerTiempoEfemeride, compararEfemeridesAsc, compararEfemeridesDesc, formatearTiempoAnotado, renderTop3CardHTML } from '../ui.js';
import { todosLosJugadores } from '../mod-jugadores.js';
import { DEFAULT_ACCIONES, DEFAULT_ACCIONES_RIVAL, asegurarCornersEnLista, esTarjetaAmarillaPropia } from '../mod-directo.js';
import { buildDistribucionChartConfig, buildTemporalChartConfig } from './graficos-partido.js';

export function buildPdfExportElement({
    partido = {},
    efemerides = [],
    statsJugadores = {},
    configAcc = DEFAULT_ACCIONES,
    resumen = {},
    chartPayload = null,
    temporalChartMode = 'carriles',
    temporalLineasFilter = 'todas'
}) {
    const par = partido || {};
    const wrapper = document.createElement('div');
    wrapper.id = 'pdf-export-wrapper';
    wrapper.style.width = '100%';
    wrapper.style.maxWidth = '100%';
    wrapper.style.backgroundColor = '#ffffff';
    wrapper.style.fontFamily = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    wrapper.style.color = '#1e293b';
    wrapper.style.boxSizing = 'border-box';

    // 1. Obtener imágenes base64 de los gráficos a alta resolución y ancho completo (1400px)
    let chart1Img = '';
    let chart2Img = '';

    if (chartPayload && window.Chart) {
        try {
            const offCanvas1 = document.createElement('canvas');
            offCanvas1.width = 1400;
            offCanvas1.height = 420;
            const ctx1 = offCanvas1.getContext('2d');
            ctx1.fillStyle = '#ffffff';
            ctx1.fillRect(0, 0, 1400, 420);

            const c1 = new Chart(offCanvas1, buildDistribucionChartConfig(chartPayload, true));
            chart1Img = offCanvas1.toDataURL('image/png');
            c1.destroy();
        } catch (e) {
            console.warn("Error generando offscreen chart 1:", e);
        }

        try {
            const offCanvas2 = document.createElement('canvas');
            offCanvas2.width = 1400;
            offCanvas2.height = 460;
            const ctx2 = offCanvas2.getContext('2d');
            ctx2.fillStyle = '#ffffff';
            ctx2.fillRect(0, 0, 1400, 460);

            const pdfChartCfg = buildTemporalChartConfig(chartPayload, temporalChartMode, temporalLineasFilter, true);
            const c2 = new Chart(offCanvas2, pdfChartCfg);
            chart2Img = offCanvas2.toDataURL('image/png');
            c2.destroy();
        } catch (e) {
            console.warn("Error generando offscreen chart 2:", e);
        }
    }

    if (!chart1Img && window.statsChartInstance) {
        try { chart1Img = window.statsChartInstance.toBase64Image(); } catch (e) { console.warn(e); }
    }
    if (!chart1Img) {
        const c1 = document.getElementById('stats-chart');
        if (c1 && c1.width > 0) { try { chart1Img = c1.toDataURL('image/png'); } catch (e) {} }
    }

    if (!chart2Img && window.temporalChartInstance) {
        try { chart2Img = window.temporalChartInstance.toBase64Image(); } catch (e) { console.warn(e); }
    }
    if (!chart2Img) {
        const c2 = document.getElementById('stats-temporal-chart');
        if (c2 && c2.width > 0) { try { chart2Img = c2.toDataURL('image/png'); } catch (e) {} }
    }

    const validPlayerIds = Object.keys(statsJugadores).filter(id => id && id !== 'undefined' && id !== 'null');

    // 2. Top 3 para Página 1
    const getTop3 = (metricKey) => {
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

    let totalFRec = 0;
    let totalFCom = 0;
    let totalTPuerta = 0;
    let totalTFuera = 0;

    efemerides.forEach(ef => {
        const eTipo = (ef.tipo || ef.accionId || '').toLowerCase();
        const accNom = (ef.nombre || '').toLowerCase();
        if (eTipo === 'falta-recibida' || accNom.includes('falta recibida')) totalFRec++;
        if (eTipo === 'falta-cometida' || accNom.includes('falta cometida')) totalFCom++;
        if ((eTipo === 'tiro-puerta' || accNom.includes('tiro a puerta') || eTipo.startsWith('gol-')) && !ef.rival && eTipo !== 'gol-rival') totalTPuerta++;
        if ((eTipo === 'tiro-fuera' || accNom.includes('tiro fuera')) && !ef.rival) totalTFuera++;
    });

    const sumFRec = validPlayerIds.reduce((sum, id) => sum + (statsJugadores[id]?.faltasRecibidas || 0), 0);
    const sumFCom = validPlayerIds.reduce((sum, id) => sum + (statsJugadores[id]?.faltasCometidas || 0), 0);
    const sumTPuerta = validPlayerIds.reduce((sum, id) => sum + (statsJugadores[id]?.tPuerta || 0), 0);
    const sumTFuera = validPlayerIds.reduce((sum, id) => sum + (statsJugadores[id]?.tFuera || 0), 0);

    totalFRec = Math.max(totalFRec, sumFRec, resumen.totalFaltasRecibidas || 0);
    totalFCom = Math.max(totalFCom, sumFCom, resumen.totalFaltasCometidas || 0);
    totalTPuerta = Math.max(totalTPuerta, sumTPuerta, resumen.totalTirosPuerta || 0);
    totalTFuera = Math.max(totalTFuera, sumTFuera, resumen.totalTirosFuera || 0);

    const top3FaltasRec = renderTop3CardHTML(`Faltas Recibidas (${totalFRec})`, 'fa-shield-halved', 'text-blue-500', 'bg-blue-50', getTop3('faltasRecibidas'));
    const top3FaltasCom = renderTop3CardHTML(`Faltas Cometidas (${totalFCom})`, 'fa-gavel', 'text-amber-600', 'bg-amber-50', getTop3('faltasCometidas'));
    const top3TPuerta = renderTop3CardHTML(`Tiros a Puerta (${totalTPuerta})`, 'fa-bullseye', 'text-emerald-500', 'bg-emerald-50', getTop3('tPuerta'));
    const top3TFuera = renderTop3CardHTML(`Tiros Fuera (${totalTFuera})`, 'fa-xmark', 'text-slate-500', 'bg-slate-100', getTop3('tFuera'));

    // 3. Filas tabla de jugadores para Página 3
    const filasJugadoresHtml = validPlayerIds.map(id => {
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
        const valColor = val > 0 ? '#10b981' : (val < 0 ? '#ef4444' : '#94a3b8');
        const valSign = val > 0 ? '+' : '';
        return `
            <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 8px 10px; font-weight: 600; color: #1e293b;">
                    #${jugDorsal} ${jugNombre}
                </td>
                <td style="padding: 8px 6px; text-align: center; color: #475569; font-weight: 600;">${mins}'</td>
                <td style="padding: 8px 6px; text-align: center; color: #10b981; font-weight: 700;">${goles}</td>
                <td style="padding: 8px 6px; text-align: center; color: #f59e0b; font-weight: 700;">${asis}</td>
                <td style="padding: 8px 6px; text-align: center; color: #0284c7; font-weight: 600;">${tPuerta}</td>
                <td style="padding: 8px 6px; text-align: center; color: #64748b; font-weight: 600;">${tFuera}</td>
                <td style="padding: 8px 6px; text-align: center; color: #2563eb; font-weight: 600;">${fRec}</td>
                <td style="padding: 8px 6px; text-align: center; color: #d97706; font-weight: 600;">${fCom}</td>
                <td style="padding: 8px 6px; text-align: center;">
                    ${amarillas > 0 ? `<span style="display: inline-block; padding: 1px 4px; background-color: #fef3c7; color: #92400e; border: 1px solid #fde68a; border-radius: 3px; font-size: 10px; font-weight: bold; margin-right: 2px;">${amarillas}A</span>` : ''}
                    ${rojas > 0 ? `<span style="display: inline-block; padding: 1px 4px; background-color: #ffe4e6; color: #9f1239; border: 1px solid #fecdd3; border-radius: 3px; font-size: 10px; font-weight: bold;">${rojas}R${st.dobleAmarilla ? ' (2ªA)' : ''}</span>` : ''}
                    ${amarillas === 0 && rojas === 0 ? '<span style="color: #cbd5e1;">-</span>' : ''}
                </td>
                <td style="padding: 8px 8px; text-align: center; font-weight: 700; color: ${valColor};">${valSign}${val}</td>
            </tr>
        `;
    }).join('');

    // 4. Eventos del timeline para Página 4+
    const ordenTimeline = localStorage.getItem('statsTimelineOrder') || 'asc';
    const sortedEfems = [...efemerides].sort(ordenTimeline === 'desc' ? compararEfemeridesDesc : compararEfemeridesAsc);

    const segundasAmarillasPdfIds = new Set();
    const amarillasCronoPdf = {};
    [...efemerides].sort(compararEfemeridesAsc).forEach(ef => {
        if (ef.jugadorId && esTarjetaAmarillaPropia(ef)) {
            amarillasCronoPdf[ef.jugadorId] = (amarillasCronoPdf[ef.jugadorId] || 0) + 1;
            if (ef.dobleAmarilla || amarillasCronoPdf[ef.jugadorId] >= 2) {
                segundasAmarillasPdfIds.add(ef.id);
            }
        }
    });

    const configRivalPdf = asegurarCornersEnLista(par.configAccionesRival || DEFAULT_ACCIONES_RIVAL);
    const eventosTimelineHtml = sortedEfems.length === 0
        ? '<div style="padding: 40px; text-align: center; color: #94a3b8; font-style: italic;">No hay acciones registradas en el partido.</div>'
        : sortedEfems.map(ef => {
            const eTipo = ef.tipo || ef.accionId;
            const acc = configAcc.find(a => a.id === eTipo) || configRivalPdf.find(a => a.id === eTipo);
            const esDobleAmPdf = Boolean(ef.dobleAmarilla || segundasAmarillasPdfIds.has(ef.id));
            const icon = ef.icon || (acc ? acc.icon : 'fa-bolt');
            const cl = esDobleAmPdf ? 'text-rose-600' : (ef.color || (acc ? acc.color : 'text-blue-500'));
            const nom = esDobleAmPdf ? '2ª Amarilla (Tarjeta Roja)' : (ef.nombre || (acc ? acc.nombre : eTipo));
            const tInfo = extraerTiempoEfemeride(ef);
            const displayTiempo = ef.tiempoAnotado || formatearTiempoAnotado(tInfo.min, tInfo.sec);
            const isSust = (eTipo === 'sustitucion' || eTipo === 'sustitucion-lesion');

            const tieneJug = Boolean(ef.jugadorId || (ef.jugadorNombre && ef.jugadorNombre !== 'undefined'));
            let jugadorDesc = '';
            if (tieneJug) {
                const dTxt = (ef.jugadorDorsal !== undefined && ef.jugadorDorsal !== null && ef.jugadorDorsal !== '' && ef.jugadorDorsal !== 'undefined') ? `#${ef.jugadorDorsal} ` : '';
                jugadorDesc = `${dTxt}${ef.jugadorNombre || ''}`;
            } else if (ef.esPropio || ef.ambito === 'propio' || eTipo === 'corner-favor') {
                jugadorDesc = resumen.miEquipoNombre || 'Mi Equipo';
            } else if (ef.rival || eTipo === 'corner-contra' || (typeof eTipo === 'string' && eTipo.includes('rival'))) {
                jugadorDesc = par.rival || 'Rival';
            } else {
                jugadorDesc = 'Equipo';
            }
            if (isSust) {
                jugadorDesc = `<span style="color: #e11d48; font-weight: bold;">Sale: #${ef.jugadorDorsal || ''} ${ef.jugadorNombre || ''}</span> <i class="fa-solid fa-arrow-right-long" style="margin: 0 6px; color: #94a3b8;"></i> <span style="color: #16a34a; font-weight: bold;">Entra: #${ef.jugadorEntraDorsal || ''} ${ef.jugadorEntraNombre || ''}</span>`;
            }

            return `
                <div class="pdf-avoid-break" style="break-inside: avoid; page-break-inside: avoid; display: flex; align-items: center; gap: 12px; padding: 9px 12px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; margin-bottom: 7px;">
                    <div style="width: 60px; text-align: center; border-right: 1px solid #f1f5f9; padding-right: 6px; flex-shrink: 0;">
                        <span style="display: block; font-weight: 800; font-size: 13px; color: #0f172a;">${displayTiempo}</span>
                        <span style="display: block; font-size: 9px; color: #94a3b8; text-transform: uppercase; font-weight: 700;">${ef.periodo || '1ª Parte'}</span>
                    </div>
                    <div style="width: 30px; height: 30px; border-radius: 50%; background: #f8fafc; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                        <i class="fa-solid ${icon} ${cl}" style="font-size: 13px;"></i>
                    </div>
                    <div style="flex: 1; min-width: 0;">
                        <div style="font-weight: 700; font-size: 13px; color: #1e293b;">${nom}</div>
                        <div style="font-size: 12px; color: #475569; margin-top: 1px;">${jugadorDesc}</div>
                        ${ef.nota ? `<div style="font-size: 10px; color: #64748b; font-style: italic; margin-top: 2px;"><i class="fa-regular fa-comment" style="margin-right: 4px;"></i>${ef.nota}</div>` : ''}
                    </div>
                </div>
            `;
        }).join('');

    const resultadoTexto = par.resultado || `${resumen.golesMios || 0} - ${resumen.golesRival || 0}`;
    const totAcc = resumen.totalAcciones || 0;
    const pctPos = totAcc > 0 ? Math.round(((resumen.positivas || 0) / totAcc) * 100) : 0;
    const cornersTexto = `${resumen.cornersFavor || 0} - ${resumen.cornersContra || 0}`;

    wrapper.innerHTML = `
        <!-- ======================= PÁGINA 1: RESUMEN Y LÍDERES ======================= -->
        <div class="pdf-page" style="padding: 18px 22px; box-sizing: border-box;">
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 18px; display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    ${resumen.eqIzdaEscudo || ''}
                    <span style="font-size: 17px; font-weight: 800; color: #1e293b;">${resumen.eqIzdaNombre || 'Mi Equipo'}</span>
                </div>
                <div style="display: flex; flex-direction: column; align-items: center;">
                    <span style="font-size: 11px; font-weight: 700; color: #64748b; background: #ffffff; border: 1px solid #e2e8f0; padding: 2px 10px; border-radius: 9999px;">
                        ${resumen.fechaHora || ''}
                    </span>
                    <span style="font-size: 22px; font-weight: 900; color: #0f172a; margin-top: 3px;">${resultadoTexto}</span>
                </div>
                <div style="display: flex; align-items: center; gap: 12px; text-align: right;">
                    <span style="font-size: 17px; font-weight: 800; color: #1e293b;">${resumen.eqDchaNombre || 'Rival'}</span>
                    ${resumen.eqDchaEscudo || ''}
                </div>
            </div>

            <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px;">
                <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px; text-align: center;">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase;">Resultado Final</div>
                    <div style="font-size: 22px; font-weight: 900; color: #1e293b; margin-top: 2px;">${resultadoTexto}</div>
                </div>
                <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px; text-align: center;">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase;">Córners (Fav - Con)</div>
                    <div style="font-size: 22px; font-weight: 900; color: #059669; margin-top: 2px;">${cornersTexto}</div>
                </div>
                <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px; text-align: center;">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase;">Total Acciones</div>
                    <div style="font-size: 22px; font-weight: 900; color: #2563eb; margin-top: 2px;">${totAcc}</div>
                </div>
                <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px; text-align: center;">
                    <div style="font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase;">% Acciones Pos.</div>
                    <div style="font-size: 22px; font-weight: 900; color: #8b5cf6; margin-top: 2px;">${pctPos}%</div>
                </div>
            </div>

            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px;">
                <h4 style="font-size: 13px; font-weight: 800; color: #1e293b; border-bottom: 1px solid #f1f5f9; padding-bottom: 8px; margin: 0 0 12px 0; display: flex; align-items: center; gap: 8px;">
                    <i class="fa-solid fa-trophy" style="color: #f59e0b;"></i> Líderes del Partido (Top 3)
                </h4>
                <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px;">
                    <div>${top3FaltasRec}</div>
                    <div>${top3FaltasCom}</div>
                    <div>${top3TPuerta}</div>
                    <div>${top3TFuera}</div>
                </div>
            </div>
        </div>

        <!-- ======================= PÁGINA 2: GRÁFICOS (ANCHO COMPLETO) ======================= -->
        <div class="pdf-page pdf-page-break-before" style="page-break-before: always; break-before: page; padding: 18px 22px; box-sizing: border-box;">
            <div style="border-bottom: 2px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 12px;">
                <h3 style="font-size: 15px; font-weight: 800; color: #1e293b; margin: 0; display: flex; align-items: center; gap: 8px;">
                    <i class="fa-solid fa-chart-pie" style="color: #2563eb;"></i> Análisis Gráfico del Partido
                </h3>
            </div>

            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; margin-bottom: 12px;">
                <h4 style="font-size: 12px; font-weight: 800; color: #334155; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px; margin: 0 0 8px 0; display: flex; align-items: center; gap: 6px;">
                    <i class="fa-solid fa-chart-column" style="color: #0284c7;"></i> Distribución de Acciones
                </h4>
                <div style="width: 100%; border-radius: 8px; overflow: hidden; background: #ffffff;">
                    ${chart1Img ? `<img src="${chart1Img}" width="1400" height="420" style="width: 100%; height: 230px; display: block; object-fit: fill;" alt="Distribución">` : '<div style="padding: 30px; text-align: center; color: #94a3b8; font-style: italic;">Sin datos registrados</div>'}
                </div>
            </div>

            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px;">
                <h4 style="font-size: 12px; font-weight: 800; color: #334155; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px; margin: 0 0 8px 0; display: flex; align-items: center; gap: 6px;">
                    <i class="fa-solid fa-timeline" style="color: #6366f1;"></i> Evolución de Acciones en el Tiempo
                </h4>
                <div style="width: 100%; border-radius: 8px; overflow: hidden; background: #ffffff;">
                    ${chart2Img ? `<img src="${chart2Img}" width="1400" height="460" style="width: 100%; height: 255px; display: block; object-fit: fill;" alt="Evolución">` : '<div style="padding: 30px; text-align: center; color: #94a3b8; font-style: italic;">Sin datos registrados</div>'}
                </div>
            </div>
        </div>

        <!-- ======================= PÁGINA 3: RENDIMIENTO POR JUGADOR (ANCHO COMPLETO) ======================= -->
        <div class="pdf-page pdf-page-break-before" style="page-break-before: always; break-before: page; padding: 18px 22px; box-sizing: border-box;">
            <div style="border-bottom: 2px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 12px;">
                <h3 style="font-size: 15px; font-weight: 800; color: #1e293b; margin: 0; display: flex; align-items: center; gap: 8px;">
                    <i class="fa-solid fa-users" style="color: #2563eb;"></i> Rendimiento por Jugador
                </h3>
                <p style="font-size: 11px; color: #64748b; margin: 3px 0 0 0;">Desglose completo de acciones individuales de cada jugador en el partido.</p>
            </div>

            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; width: 100%;">
                <table style="width: 100%; border-collapse: collapse; font-size: 11px; text-align: left;">
                    <thead style="background: #f8fafc; color: #475569; font-weight: 700; text-transform: uppercase; border-bottom: 1px solid #e2e8f0;">
                        <tr>
                            <th style="padding: 9px 10px;">Jugador</th>
                            <th style="padding: 9px 6px; text-align: center; color: #2563eb;">Min</th>
                            <th style="padding: 9px 6px; text-align: center; color: #10b981;">Gol</th>
                            <th style="padding: 9px 6px; text-align: center; color: #f59e0b;">Asis</th>
                            <th style="padding: 9px 6px; text-align: center; color: #0284c7;">T.Puerta</th>
                            <th style="padding: 9px 6px; text-align: center; color: #64748b;">T.Fuera</th>
                            <th style="padding: 9px 6px; text-align: center; color: #2563eb;">F.Recib.</th>
                            <th style="padding: 9px 6px; text-align: center; color: #d97706;">F.Comet.</th>
                            <th style="padding: 9px 6px; text-align: center; color: #e11d48;">Tarjetas</th>
                            <th style="padding: 9px 8px; text-align: center; color: #6366f1;">Valoración</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${filasJugadoresHtml || '<tr><td colspan="10" style="padding: 20px; text-align: center; color: #94a3b8;">No hay datos disponibles</td></tr>'}
                    </tbody>
                </table>
            </div>
        </div>

        <!-- ======================= PÁGINA 4+: TIMELINE COMPLETO ======================= -->
        <div class="pdf-page pdf-page-break-before" style="page-break-before: always; break-before: page; padding: 18px 22px; box-sizing: border-box;">
            <div style="border-bottom: 2px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 12px; display: flex; align-items: center; justify-content: space-between;">
                <div>
                    <h3 style="font-size: 15px; font-weight: 800; color: #1e293b; margin: 0; display: flex; align-items: center; gap: 8px;">
                        <i class="fa-solid fa-clock-rotate-left" style="color: #2563eb;"></i> Timeline del Partido (Cronología Completa)
                    </h3>
                    <p style="font-size: 11px; color: #64748b; margin: 3px 0 0 0;">Todas las acciones registradas en orden cronológico detallado.</p>
                </div>
                <span style="font-size: 11px; font-weight: 800; background: #f1f5f9; color: #334155; padding: 4px 10px; border-radius: 9999px;">
                    ${sortedEfems.length} acciones
                </span>
            </div>

            <div style="width: 100%;">
                ${eventosTimelineHtml}
            </div>
        </div>
    `;

    return wrapper;
}

export async function exportarPartidoPDF(state, btn = null) {
    const par = state?.partido;
    if (!par) {
        mostrarNotificacion("No hay estadísticas activas para exportar", true);
        return;
    }

    const originalBtnHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-2"></i> Generando PDF...';
    }

    mostrarNotificacion("Generando PDF estructurado del partido...", false);

    try {
        if (typeof window.html2pdf === 'undefined') {
            await new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
                s.onload = resolve;
                s.onerror = () => reject(new Error("No se pudo cargar el módulo generador de PDF"));
                document.head.appendChild(s);
            });
        }

        const rivalSlug = (par.rival || 'rival').toLowerCase().replace(/[^a-z0-9]/g, '-');
        const fechaSlug = par.fecha || new Date().toISOString().split('T')[0];
        const filename = `estadisticas-${rivalSlug}-${fechaSlug}.pdf`;

        const printWrapper = buildPdfExportElement(state);

        const imgs = Array.from(printWrapper.querySelectorAll('img'));
        await Promise.all(imgs.map(img => {
            if (img.complete && img.naturalHeight > 0) return Promise.resolve();
            return new Promise(res => {
                img.onload = res;
                img.onerror = res;
                if (img.decode) {
                    img.decode().then(res).catch(res);
                } else {
                    setTimeout(res, 80);
                }
            });
        }));

        const opt = {
            margin:       [8, 8, 8, 8],
            filename:     filename,
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  {
                scale: 2,
                useCORS: true,
                allowTaint: false,
                letterRendering: true,
                scrollX: 0,
                scrollY: 0,
                logging: false
            },
            jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' },
            pagebreak:    { mode: ['css', 'legacy'], before: '.pdf-page-break-before', avoid: '.pdf-avoid-break' }
        };

        let pdfBlob = null;
        try {
            pdfBlob = await window.html2pdf().set(opt).from(printWrapper).outputPdf('blob');
        } catch (blobErr) {
            console.warn("outputPdf blob falló, intentando descarga directa con html2pdf.save():", blobErr);
            await window.html2pdf().set(opt).from(printWrapper).save();
            mostrarNotificacion("PDF descargado con éxito");
            return;
        }

        if (!pdfBlob) {
            throw new Error("No se pudo generar el archivo PDF");
        }

        const file = new File([pdfBlob], filename, { type: "application/pdf" });
        let compartido = false;

        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
            try {
                await navigator.share({
                    title: `Estadísticas: ${par.rival || 'Partido'}`,
                    text: `Resumen de estadísticas del partido contra ${par.rival || 'el rival'}`,
                    files: [file]
                });
                compartido = true;
                mostrarNotificacion("PDF compartido con éxito");
            } catch (shareErr) {
                console.log("Compartir no disponible o cancelado por el usuario, procediendo a descarga directa:", shareErr);
            }
        }

        if (!compartido) {
            const url = window.URL.createObjectURL(pdfBlob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => {
                window.URL.revokeObjectURL(url);
                a.remove();
            }, 1500);
            mostrarNotificacion("PDF descargado con éxito");
        }
    } catch (err) {
        console.error("Error al exportar PDF:", err);
        mostrarNotificacion("Error al generar PDF: " + (err.message || "desconocido"), true);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalBtnHtml;
        }
    }
}
