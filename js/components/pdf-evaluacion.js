import { mostrarNotificacion } from '../ui.js';
import {
    ESCALA_TECNIFICACION,
    obtenerSeccionesPorPerfil,
    calcularPromediosEvaluacion,
    formatearMesNombre,
    perfilPorPosicion
} from './tecnificacion-criterios.js';

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function slugify(texto) {
    return String(texto || 'evaluacion')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'evaluacion';
}

let modalState = null;
let modalBound = false;

function buildPrintableSheetHTML(state) {
    const secciones = obtenerSeccionesPorPerfil(state.perfil);
    const rolLabel = state.perfil === 'portero' ? 'PORTERO' : 'JUGADOR';
    const jugadorNombre = (state.jugador?.nombre || 'Sin nombre').toUpperCase();
    const entrenadorNombre = (state.entrenador || '').trim().toUpperCase() || '—';
    const mesTexto = (state.mesNombre || formatearMesNombre(state.mes) || '').trim().toUpperCase() || '—';
    const subtitulo = (state.academiaSubtitulo || '').trim() || `${state.equipoNombre || 'Club'}. Tecnificación de fútbol`;
    const pie = (state.academiaPie || '').trim().toUpperCase() || (state.equipoNombre || 'TECNIFICACIÓN').toUpperCase();
    const loMejor = (state.loMejor || '').trim();
    const objetivoProximo = (state.objetivoProximo || '').trim();

    const legendHTML = ESCALA_TECNIFICACION.map(item => `
        <span style="display:inline-flex;align-items:center;gap:4px;white-space:nowrap;">
            <strong style="font-weight:800;color:#0f172a;">${item.valor}</strong>
            <span style="color:#1e293b;">${escapeHtml(item.texto)}</span>
        </span>
    `).join('');

    const renderSectionTable = (sec, compactGap = false) => {
        const rowsHTML = sec.criterios.map(c => {
            const val = Number(state.puntuaciones?.[c.key] || 0);
            const cells = [1, 2, 3, 4, 5].map(n => {
                const selected = val === n;
                return `
                    <td style="border:1px solid #475569;text-align:center;padding:2px 0;width:38px;cursor:${state.readOnly ? 'default' : 'pointer'};vertical-align:middle;"
                        ${state.readOnly ? '' : `data-score-key="${escapeHtml(c.key)}" data-score-val="${n}"`}>
                        <span style="display:inline-block;min-width:19px;padding:1px 4px;border-radius:3px;font-size:11px;line-height:1.25;${selected ? 'background-color:#fde047;color:#0f172a;font-weight:800;box-shadow:inset 0 0 0 1px #eab308;' : 'color:#1e293b;font-weight:600;'}">${n}</span>
                    </td>
                `;
            }).join('');

            return `
                <tr>
                    <td style="border:1px solid #475569;padding:2.5px 8px;font-size:11px;font-weight:500;color:#0f172a;background:#ffffff;line-height:1.28;">
                        ${escapeHtml(c.label)}
                    </td>
                    ${cells}
                </tr>
            `;
        }).join('');

        return `
            <table style="width:100%;border-collapse:collapse;margin-bottom:${compactGap ? '0' : '7px'};table-layout:fixed;">
                <thead>
                    <tr style="background:#132238;color:#ffffff;">
                        <th style="border:1px solid #132238;padding:3px 8px;text-align:left;font-size:11px;font-weight:800;letter-spacing:0.4px;text-transform:uppercase;">
                            ${escapeHtml(sec.titulo)}
                        </th>
                        <th style="border:1px solid #132238;padding:3px 0;text-align:center;font-size:11px;font-weight:800;width:38px;">1</th>
                        <th style="border:1px solid #132238;padding:3px 0;text-align:center;font-size:11px;font-weight:800;width:38px;">2</th>
                        <th style="border:1px solid #132238;padding:3px 0;text-align:center;font-size:11px;font-weight:800;width:38px;">3</th>
                        <th style="border:1px solid #132238;padding:3px 0;text-align:center;font-size:11px;font-weight:800;width:38px;">4</th>
                        <th style="border:1px solid #132238;padding:3px 0;text-align:center;font-size:11px;font-weight:800;width:38px;">5</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHTML}
                </tbody>
            </table>
        `;
    };

    const secTec = secciones[0];
    const secTac = secciones[1];
    const secFis = secciones[2];
    const secPsi = secciones[3];

    return `
        <div style="background:#ffffff;color:#0f172a;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;width:100%;box-sizing:border-box;">
            <!-- Banda superior oscura -->
            <div style="background:#1c2530;color:#ffffff;padding:11px 18px;display:flex;align-items:center;justify-content:space-between;gap:12px;">
                <div style="font-size:18px;font-weight:800;letter-spacing:0.4px;text-transform:uppercase;line-height:1.1;">EVALUACIÓN MENSUAL</div>
                <div style="font-size:12px;font-weight:600;color:#e2e8f0;text-align:right;line-height:1.2;">${escapeHtml(subtitulo)}</div>
            </div>

            <div style="padding:12px 18px 10px 18px;">
                <!-- Cabecera Portero/Jugador - Entrenador - Mes -->
                <div style="border:1.5px solid #1e3a5f;padding:5px 10px;margin-bottom:6px;display:flex;align-items:center;gap:12px;background:#ffffff;">
                    <span style="font-size:11.5px;font-weight:800;color:#1e3a5f;letter-spacing:0.3px;text-transform:uppercase;white-space:nowrap;">${rolLabel}</span>
                    <span style="font-size:12.5px;font-weight:700;color:#0f172a;text-transform:uppercase;">${escapeHtml(jugadorNombre)}</span>
                </div>

                <div style="display:grid;grid-template-columns:1.75fr 1fr;gap:8px;margin-bottom:7px;">
                    <div style="border:1.5px solid #1e3a5f;padding:5px 10px;display:flex;align-items:center;gap:10px;background:#ffffff;">
                        <span style="font-size:11.5px;font-weight:800;color:#1e3a5f;letter-spacing:0.3px;text-transform:uppercase;white-space:nowrap;">ENTRENADOR</span>
                        <span style="font-size:12px;font-weight:600;color:#0f172a;text-transform:uppercase;">${escapeHtml(entrenadorNombre)}</span>
                    </div>
                    <div style="border:1.5px solid #1e3a5f;padding:5px 10px;display:flex;align-items:center;gap:10px;background:#ffffff;">
                        <span style="font-size:11.5px;font-weight:800;color:#1e3a5f;letter-spacing:0.3px;text-transform:uppercase;white-space:nowrap;">MES</span>
                        <span style="font-size:12px;font-weight:600;color:#0f172a;text-transform:uppercase;">${escapeHtml(mesTexto)}</span>
                    </div>
                </div>

                <!-- Leyenda 1 a 5 -->
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;padding:3px 2px 6px 2px;font-size:11px;">
                    ${legendHTML}
                </div>

                <!-- Tablas de evaluación -->
                ${secTec ? renderSectionTable(secTec, false) : ''}

                <!-- Bloque Táctico + Físico pegados como en la plantilla -->
                <div style="margin-bottom:7px;">
                    ${secTac ? renderSectionTable(secTac, true) : ''}
                    ${secFis ? renderSectionTable(secFis, true) : ''}
                </div>

                ${secPsi ? renderSectionTable(secPsi, false) : ''}

                <!-- Cajas inferiores de texto -->
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
                    <div data-focus-box="loMejor" style="border:1.5px solid #475569;display:flex;flex-direction:column;min-height:84px;background:#ffffff;cursor:${state.readOnly ? 'default' : 'pointer'};">
                        <div style="border-bottom:1.2px solid #475569;padding:4px 8px;font-size:11.5px;font-weight:800;color:#0f172a;text-transform:uppercase;letter-spacing:0.3px;">
                            LO MEJOR DEL MES
                        </div>
                        <div style="padding:6px 8px;font-size:10px;line-height:1.4;color:#1e293b;white-space:pre-wrap;flex:1;">${loMejor ? escapeHtml(loMejor) : '<span style="color:#94a3b8;font-style:italic;">(Sin observaciones)</span>'}</div>
                    </div>
                    <div data-focus-box="objetivoProximo" style="border:1.5px solid #475569;display:flex;flex-direction:column;min-height:84px;background:#ffffff;cursor:${state.readOnly ? 'default' : 'pointer'};">
                        <div style="border-bottom:1.2px solid #475569;padding:4px 8px;font-size:11.5px;font-weight:800;color:#0f172a;text-transform:uppercase;letter-spacing:0.3px;">
                            OBJETIVO PARA EL PRÓXIMO MES
                        </div>
                        <div style="padding:6px 8px;font-size:10px;line-height:1.4;color:#1e293b;white-space:pre-wrap;flex:1;">${objetivoProximo ? escapeHtml(objetivoProximo) : '<span style="color:#94a3b8;font-style:italic;">(Sin objetivos definidos)</span>'}</div>
                    </div>
                </div>

                <!-- Pie de academia / club -->
                <div style="margin-top:12px;text-align:center;font-size:15px;font-weight:900;font-style:italic;letter-spacing:0.8px;color:#132238;text-transform:uppercase;">
                    ${escapeHtml(pie)}
                </div>
            </div>
        </div>
    `;
}

function renderSheet() {
    const sheetEl = document.getElementById('print-evaluacion-sheet');
    if (!sheetEl || !modalState) return;
    sheetEl.innerHTML = buildPrintableSheetHTML(modalState);

    if (!modalState.readOnly) {
        sheetEl.querySelectorAll('[data-score-key]').forEach(cell => {
            cell.addEventListener('click', () => {
                const key = cell.getAttribute('data-score-key');
                const val = parseInt(cell.getAttribute('data-score-val'), 10);
                if (!key || !Number.isFinite(val)) return;
                if (Number(modalState.puntuaciones[key]) === val) {
                    delete modalState.puntuaciones[key];
                } else {
                    modalState.puntuaciones[key] = val;
                }
                renderSheet();
                updateInformeScoreSummary();
            });
        });

        sheetEl.querySelectorAll('[data-focus-box]').forEach(box => {
            box.addEventListener('click', () => {
                const field = box.getAttribute('data-focus-box');
                const targetId = field === 'loMejor' ? 'informe-input-lomejor' : 'informe-input-objetivo';
                const el = document.getElementById(targetId);
                if (el) {
                    el.focus();
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            });
        });
    }
}

function updateInformeScoreSummary() {
    const el = document.getElementById('informe-tecnificacion-media');
    if (!el || !modalState) return;
    const calc = calcularPromediosEvaluacion(modalState.puntuaciones, modalState.perfil);
    el.textContent = calc.mediaGlobal > 0 ? `Media: ${calc.mediaGlobal.toFixed(2)} / 5 (${calc.totalRespondidas} ítems)` : 'Sin puntuaciones';
}

function syncInputsFromState() {
    if (!modalState) return;
    modalState.perfil = modalState.perfil === 'portero' ? 'portero' : 'jugador';
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val ?? '';
    };
    setVal('informe-input-mes', modalState.mes);
    setVal('informe-input-mes-nombre', modalState.mesNombre);
    setVal('informe-input-perfil', modalState.perfil);
    setVal('informe-input-entrenador', modalState.entrenador);
    setVal('informe-input-subtitulo', modalState.academiaSubtitulo);
    setVal('informe-input-pie', modalState.academiaPie);
    setVal('informe-input-lomejor', modalState.loMejor);
    setVal('informe-input-objetivo', modalState.objetivoProximo);

    const btnSave = document.getElementById('btn-informe-guardar-historico');
    if (btnSave) {
        btnSave.classList.toggle('hidden', Boolean(modalState.readOnly));
    }
    updateInformeScoreSummary();
}

function closeInformeModal() {
    const modal = document.getElementById('modal-informe-tecnificacion');
    if (modal) modal.classList.add('hidden');
}

async function descargarInformePDF() {
    if (!modalState) return;
    const sheetEl = document.getElementById('print-evaluacion-sheet');
    if (!sheetEl) return;

    const btnPdf = document.getElementById('btn-informe-descargar-pdf');
    const origHtml = btnPdf ? btnPdf.innerHTML : '';
    if (btnPdf) {
        btnPdf.disabled = true;
        btnPdf.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> PDF...';
    }

    try {
        if (typeof window.html2pdf === 'undefined') {
            await new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';
                s.onload = resolve;
                s.onerror = () => reject(new Error('No se pudo cargar html2pdf'));
                document.head.appendChild(s);
            });
        }

        const jugSlug = slugify(modalState.jugador?.nombre || 'jugador');
        const mesSlug = slugify(modalState.mesNombre || modalState.mes || 'mensual');
        const filename = `evaluacion-${jugSlug}-${mesSlug}.pdf`;

        const clone = document.createElement('div');
        clone.style.width = '194mm';
        clone.style.background = '#ffffff';
        clone.innerHTML = buildPrintableSheetHTML({ ...modalState, readOnly: true });

        const opt = {
            margin: [8, 8, 8, 8],
            filename,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: {
                scale: 2,
                useCORS: true,
                allowTaint: false,
                letterRendering: true,
                scrollX: 0,
                scrollY: 0,
                logging: false
            },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        const pdfBlob = await window.html2pdf().set(opt).from(clone).outputPdf('blob');
        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        if (isMobile && navigator.share && typeof File === 'function') {
            try {
                const file = new File([pdfBlob], filename, { type: 'application/pdf' });
                if (!navigator.canShare || navigator.canShare({ files: [file] })) {
                    await navigator.share({
                        title: `Evaluación ${modalState.jugador?.nombre || ''}`,
                        files: [file]
                    });
                    mostrarNotificacion('Informe PDF compartido');
                    return;
                }
            } catch (shareErr) {
                if (shareErr && shareErr.name === 'AbortError') return;
            }
        }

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
        mostrarNotificacion('Informe PDF descargado');
    } catch (err) {
        console.error('Error generando PDF de evaluación:', err);
        mostrarNotificacion('Error al generar el PDF del informe', true);
    } finally {
        if (btnPdf) {
            btnPdf.disabled = false;
            btnPdf.innerHTML = origHtml;
        }
    }
}

function bindInformeEvents() {
    if (modalBound) return;
    modalBound = true;

    document.getElementById('btn-close-modal-informe')?.addEventListener('click', closeInformeModal);
    document.getElementById('btn-cancel-modal-informe')?.addEventListener('click', closeInformeModal);

    document.getElementById('modal-informe-tecnificacion')?.addEventListener('click', (e) => {
        if (e.target.id === 'modal-informe-tecnificacion') closeInformeModal();
    });

    const onFieldChange = (id, prop, { upper = false, syncMonthName = false } = {}) => {
        document.getElementById(id)?.addEventListener('input', (e) => {
            if (!modalState) return;
            const raw = e.target.value;
            modalState[prop] = upper ? raw.toUpperCase() : raw;
            if (syncMonthName) {
                const mesNom = formatearMesNombre(raw);
                modalState.mesNombre = mesNom;
                const mnEl = document.getElementById('informe-input-mes-nombre');
                if (mnEl) mnEl.value = mesNom;
                if (typeof modalState.onMonthSelected === 'function') {
                    const loaded = modalState.onMonthSelected(raw);
                    if (loaded) {
                        modalState.evaluacionId = loaded.id || '';
                        modalState.fecha = loaded.fecha || modalState.fecha;
                        modalState.puntuaciones = { ...(loaded.puntuaciones || {}) };
                        modalState.perfil = loaded.perfil === 'portero'
                            ? 'portero'
                            : (loaded.perfil === 'jugador' ? 'jugador' : perfilPorPosicion(modalState.jugador?.posicion));
                        modalState.entrenador = loaded.entrenador || modalState.entrenador;
                        modalState.academiaSubtitulo = loaded.academiaSubtitulo || modalState.academiaSubtitulo;
                        modalState.academiaPie = loaded.academiaPie || modalState.academiaPie;
                        modalState.loMejor = loaded.loMejor || '';
                        modalState.objetivoProximo = loaded.objetivoProximo || '';
                        syncInputsFromState();
                    } else {
                        const veniaDeGuardada = Boolean(modalState.evaluacionId);
                        modalState.evaluacionId = '';
                        const hoyStr = new Date().toISOString().split('T')[0];
                        if (/^\d{4}-\d{2}$/.test(raw)) {
                            modalState.fecha = hoyStr.startsWith(raw) ? hoyStr : `${raw}-01`;
                        }
                        if (veniaDeGuardada) {
                            modalState.perfil = perfilPorPosicion(modalState.jugador?.posicion);
                            syncInputsFromState();
                        }
                    }
                }
            }
            renderSheet();
            updateInformeScoreSummary();
        });
    };

    onFieldChange('informe-input-mes', 'mes', { syncMonthName: true });
    onFieldChange('informe-input-mes-nombre', 'mesNombre');
    onFieldChange('informe-input-entrenador', 'entrenador');
    onFieldChange('informe-input-subtitulo', 'academiaSubtitulo');
    onFieldChange('informe-input-pie', 'academiaPie');
    onFieldChange('informe-input-lomejor', 'loMejor');
    onFieldChange('informe-input-objetivo', 'objetivoProximo');

    document.getElementById('informe-input-perfil')?.addEventListener('change', (e) => {
        if (!modalState) return;
        modalState.perfil = e.target.value === 'portero' ? 'portero' : 'jugador';
        renderSheet();
        updateInformeScoreSummary();
    });

    document.getElementById('btn-informe-imprimir')?.addEventListener('click', () => {
        if (!modalState) return;
        renderSheet();
        setTimeout(() => {
            window.print();
        }, 60);
    });

    document.getElementById('btn-informe-descargar-pdf')?.addEventListener('click', descargarInformePDF);

    document.getElementById('btn-informe-guardar-historico')?.addEventListener('click', async () => {
        if (!modalState || modalState.readOnly || typeof modalState.onSave !== 'function') return;
        const btn = document.getElementById('btn-informe-guardar-historico');
        const origHtml = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Guardando...';
        }
        try {
            const savedId = await modalState.onSave({ ...modalState });
            if (savedId) modalState.evaluacionId = savedId;
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = origHtml;
            }
        }
    });
}

export function abrirInformeEvaluacionModal({
    jugador,
    equipoNombre = '',
    evaluacion = null,
    entrenadorDefault = '',
    subtituloDefault = '',
    pieDefault = '',
    readOnly = false,
    onMonthSelected = null,
    onSave = null
}) {
    bindInformeEvents();

    const hoy = new Date();
    const ymDefault = evaluacion?.mes || `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
    const mesNombreDefault = evaluacion?.mesNombre || formatearMesNombre(ymDefault);

    const perfilDetectado = perfilPorPosicion(jugador?.posicion);
    const perfilInicial = evaluacion?.perfil
        ? (evaluacion.perfil === 'portero' ? 'portero' : 'jugador')
        : perfilDetectado;

    modalState = {
        evaluacionId: evaluacion?.id || '',
        jugador,
        equipoNombre,
        fecha: evaluacion?.fecha || hoy.toISOString().split('T')[0],
        mes: ymDefault,
        mesNombre: mesNombreDefault,
        periodo: evaluacion?.periodo || 'Mensual',
        perfil: perfilInicial,
        entrenador: evaluacion?.entrenador || entrenadorDefault || '',
        academiaSubtitulo: evaluacion?.academiaSubtitulo || subtituloDefault || `${equipoNombre || 'Academia'}. Tecnificación de fútbol`,
        academiaPie: evaluacion?.academiaPie || pieDefault || (equipoNombre || 'TECNIFICACIÓN').toUpperCase(),
        puntuaciones: { ...(evaluacion?.puntuaciones || {}) },
        loMejor: evaluacion?.loMejor || '',
        objetivoProximo: evaluacion?.objetivoProximo || '',
        readOnly,
        onMonthSelected,
        onSave
    };

    const titleEl = document.getElementById('modal-informe-titulo-jugador');
    if (titleEl) {
        titleEl.textContent = jugador ? `#${jugador.dorsal ?? '-'} ${jugador.nombre}` : 'Informe Mensual';
    }

    syncInputsFromState();
    renderSheet();

    const modal = document.getElementById('modal-informe-tecnificacion');
    if (modal) modal.classList.remove('hidden');
}
